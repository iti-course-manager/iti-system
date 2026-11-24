import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import {
  filterRoundTabs,
  getMainSheetTabs,
  readMainRegistrationSheet,
  readRegistrationHeaders,
} from "@/lib/googleSheets";

export const dynamic = "force-dynamic";

const MAX_RESULTS = 8;

export type SearchResult =
  | { kind: "round"; name: string; detail: string; href: string }
  | { kind: "applicant"; name: string; detail: string; href: string };

/**
 * Role-scoped global search (name / phone / email / national ID / round).
 * Admins search everything and see phones; staff are limited to applicants
 * in their assigned rounds and never receive phone numbers. Contact columns
 * beyond name are match-only — never rendered (see interviews rule).
 */
export async function GET(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const raw = (request.nextUrl.searchParams.get("q") ?? "").trim();
  if (raw.length < 2 || raw.length > 50) {
    return NextResponse.json({ success: true, results: [] });
  }
  const q = raw.toLowerCase();
  const qDigits = raw.replace(/\D/g, "");

  const role = session.user.role;
  const isAdmin = role === "admin" || role === "system_admin";
  const assigned = new Set(session.user.assignedRounds ?? []);

  const sheetId = process.env.MAIN_SPREADSHEET_ID;
  if (!sheetId) {
    return NextResponse.json({ success: true, results: [] });
  }

  const [headers, rows, allTabs] = await Promise.all([
    readRegistrationHeaders(sheetId).catch(() => [] as string[]),
    readMainRegistrationSheet(sheetId).catch(() => [] as string[][]),
    getMainSheetTabs().catch(() => [] as string[]),
  ]);

  const norm = headers.map((h) => String(h ?? "").toLowerCase().trim());
  const interviewIdx = norm.findIndex((h) => h === "interview");
  const roundIdx = norm.findIndex((h) => h === "round");
  const emailIdx = norm.findIndex((h) => h.includes("email") || h.includes("e-mail"));
  const nationalIdx = norm.findIndex((h) => h === "id" || h.includes("national"));

  const results: SearchResult[] = [];

  // Round tabs match first (visible rounds only for staff).
  const rounds = filterRoundTabs(allTabs).filter((t) => isAdmin || assigned.has(t));
  for (const round of rounds) {
    if (round.toLowerCase().includes(q)) {
      results.push({
        kind: "round",
        name: round,
        detail: "Classroom round",
        href: `/classroom?round=${encodeURIComponent(round)}`,
      });
      if (results.length >= MAX_RESULTS) {
        return NextResponse.json({ success: true, results });
      }
    }
  }

  for (const row of rows) {
    const name = String(row[3] || row[2] || "").trim();
    if (!name) continue;
    const phone = String(row[5] || "");
    const round = roundIdx !== -1 ? String(row[roundIdx] ?? "").trim() : "";
    // Staff only ever see applicants inside their own rounds.
    if (!isAdmin && (!round || !assigned.has(round))) continue;

    const haystacks = [name.toLowerCase()];
    if (emailIdx !== -1) haystacks.push(String(row[emailIdx] ?? "").toLowerCase());
    if (nationalIdx !== -1) haystacks.push(String(row[nationalIdx] ?? "").toLowerCase());
    const phoneDigits = phone.replace(/\D/g, "");
    const matched =
      haystacks.some((h) => h.includes(q)) ||
      (qDigits.length >= 3 && phoneDigits.includes(qDigits));
    if (!matched) continue;

    const interview =
      interviewIdx !== -1 ? String(row[interviewIdx] ?? "").trim() : "";
    results.push({
      kind: "applicant",
      name: isAdmin && phone ? `${name} · ${phone}` : name,
      detail: [round || "Unallocated", interview || "No verdict"].join(" · "),
      href: round ? `/classroom?round=${encodeURIComponent(round)}` : "/interviews",
    });
    if (results.length >= MAX_RESULTS) break;
  }

  return NextResponse.json({ success: true, results });
}
