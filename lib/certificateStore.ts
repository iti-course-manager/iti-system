/**
 * Server-only certificate IO for the `Certificates` settings tab.
 * Client components must import from lib/certificates.ts (pure) instead.
 */

import { cache } from "react";
import {
  addSheetRow,
  getAuthClient,
  getSettingsSpreadsheetId,
  invalidateTabsCache,
} from "@/lib/googleSheets";
import { getCollection, upsertCertificateInDb, saveDb } from "@/lib/db";
import { listDocuments, pgDocumentsEnabled, upsertDocument } from "@/lib/server/db/documentStore";
import { asSheetText } from "@/lib/validators";
import {
  CERTIFICATES_TAB,
  CERTIFICATE_HEADERS,
  buildCertificateId,
  checkCertificateEligibility,
  findActiveCertificate,
  findCertificateByVerificationCode,
  normalizeCertificateNationalId,
  parseCertificateRows,
  serializeCertificate,
  type Certificate,
} from "@/lib/certificates";

const cacheTtlMs = 5 * 60_000;
let cacheBox: { data: Certificate[]; ts: number } | null = null;

export function invalidateCertificateCache(): void {
  cacheBox = null;
}

async function ensureTab(spreadsheetId: string): Promise<void> {
  const sheets = await getAuthClient();
  await sheets.spreadsheets.batchUpdate({
    spreadsheetId,
    requestBody: {
      requests: [
        {
          addSheet: {
            properties: {
              title: CERTIFICATES_TAB,
              gridProperties: { frozenRowCount: 1 },
            },
          },
        },
      ],
    },
  });
  await sheets.spreadsheets.values.update({
    spreadsheetId,
    range: `'${CERTIFICATES_TAB}'!A1`,
    valueInputOption: "USER_ENTERED",
    requestBody: { values: [[...CERTIFICATE_HEADERS]] },
  });
  invalidateTabsCache();
}

async function readCertificateRows(spreadsheetId: string): Promise<string[][]> {
  const sheets = await getAuthClient();
  try {
    const response = await sheets.spreadsheets.values.get({
      spreadsheetId,
      range: `'${CERTIFICATES_TAB}'!A:K`,
    });
    return (response.data.values ?? []) as string[][];
  } catch (error: unknown) {
    const err = error as { code?: number; message?: string };
    if (err.code === 400 || (err.message && err.message.includes("Unable to parse range"))) {
      await ensureTab(spreadsheetId);
      return [[...CERTIFICATE_HEADERS]];
    }
    throw error;
  }
}

export async function fetchAllCertificates(throwOnError = false): Promise<Certificate[]> {
  let spreadsheetId: string;
  try {
    spreadsheetId = getSettingsSpreadsheetId();
  } catch (error) {
    console.error("SETTINGS_SPREADSHEET_ID missing");
    if (throwOnError) throw error;
    return [];
  }
  try {
    return parseCertificateRows(await readCertificateRows(spreadsheetId));
  } catch (error) {
    console.error("Error getting certificates:", error);
    if (throwOnError) throw error;
    return [];
  }
}

/**
 * Read all certificates from the DB `certificates` collection.
 * Falls back to an empty array if the collection doesn't exist yet.
 */
export async function getAllCertificatesFromDb(): Promise<Certificate[]> {
  try {
    const docs = pgDocumentsEnabled()
      ? await listDocuments("certificates")
      : ((await getCollection("certificates")).find() as Record<string, unknown>[]);
    return docs.map((doc) => ({
      certificateId: String(doc.certificateId || ""),
      nationalId: String(doc.nationalId || ""),
      studentName: String(doc.studentName || ""),
      course: String(doc.course || ""),
      round: String(doc.round || ""),
      total: String(doc.total || ""),
      result: String(doc.result || ""),
      issuedAt: String(doc.issuedAt || ""),
      issuedBy: String(doc.issuedBy || ""),
      status: (doc.status as Certificate["status"]) || "issued",
      templateVersion: String(doc.templateVersion || "1"),
    }));
  } catch (error) {
    console.error("Error getting certificates from DB:", error);
    return [];
  }
}

async function getAllCertificatesCached(): Promise<Certificate[]> {
  if (cacheBox && Date.now() - cacheBox.ts < cacheTtlMs) return cacheBox.data;
  // DB-primary (dual-written on every issue/revoke); fall back to Sheets only
  // when the DB is empty, then populate the DB from what Sheets returned.
  const fromDb = await getAllCertificatesFromDb();
  if (fromDb.length > 0) {
    cacheBox = { data: fromDb, ts: Date.now() };
    return fromDb;
  }
  const data = await fetchAllCertificates();
  if (data.length > 0) {
    void (async () => {
      try {
        if (pgDocumentsEnabled()) {
          for (const cert of data) {
            await upsertDocument("certificates", cert.certificateId, cert as unknown as Record<string, unknown>);
          }
        } else {
          for (const cert of data) {
            await upsertCertificateInDb(cert as unknown as Record<string, unknown>, false);
          }
          await saveDb();
        }
      } catch (e) {
        console.error("Failed to populate certificates DB from Sheets:", e);
      }
    })();
    cacheBox = { data, ts: Date.now() };
  }
  return data;
}

export const getAllCertificates = cache(async (): Promise<Certificate[]> => {
  return [...(await getAllCertificatesCached())].map((certificate) => ({ ...certificate }));
});

/** Certificates for one National ID (case/digit-normalized), newest issue first. */
export async function getCertificatesForStudent(nationalId: string): Promise<Certificate[]> {
  const id = normalizeCertificateNationalId(nationalId);
  if (!id) return [];
  const all = await getAllCertificatesCached();
  return all
    .filter((certificate) => normalizeCertificateNationalId(certificate.nationalId) === id)
    .map((certificate) => ({ ...certificate }));
}

/**
 * Public verification lookup by certificate id (the code printed on the
 * certificate/QR). Returns null for blank or unknown codes.
 */
export async function getCertificateByVerificationCode(
  code: string,
): Promise<Certificate | null> {
  if (!String(code ?? "").trim()) return null;
  const all = await getAllCertificatesCached();
  const found = findCertificateByVerificationCode(all, code);
  return found ? { ...found } : null;
}

export type IssueCertificateInput = {
  nationalId: string;
  studentName: string;
  course: string;
  round: string;
  total: string;
  result: string;
  finalized: boolean;
  finalStatus: string;
  issuedBy: string;
};

/**
 * Issues (or re-voices) a certificate after eligibility checks. Never deletes:
 * a revoked certificate stays on file, and a new active row may be appended.
 */
export async function issueCertificate(
  input: IssueCertificateInput,
): Promise<{ success: true; certificate: Certificate } | { success: false; error: string }> {
  const nationalId = normalizeCertificateNationalId(input.nationalId);
  const all = await getAllCertificatesCached();
  const existing = all.filter(
    (certificate) => normalizeCertificateNationalId(certificate.nationalId) === nationalId,
  );
  const eligibility = checkCertificateEligibility({
    nationalId,
    finalized: input.finalized,
    finalStatus: input.finalStatus,
    existing,
    course: input.course,
    round: input.round,
  });
  if (!eligibility.eligible) return { success: false, error: eligibility.reason };

  const baseId = buildCertificateId({ nationalId, course: input.course, round: input.round });
  let certificateId = baseId;
  if (all.some((certificate) => certificate.certificateId === certificateId)) {
    let revision = 2;
    while (all.some((certificate) => certificate.certificateId === `${baseId}-R${revision}`)) {
      revision += 1;
    }
    certificateId = `${baseId}-R${revision}`;
  }

  const certificate: Certificate = {
    certificateId,
    nationalId,
    studentName: input.studentName.trim(),
    course: input.course.trim(),
    round: input.round.trim(),
    total: input.total.trim(),
    result: input.result.trim() || "Pass",
    issuedAt: new Date().toISOString(),
    issuedBy: input.issuedBy.trim(),
    status: "issued",
    templateVersion: "1",
  };

  // DB first (primary), Sheets backup best-effort.
  try {
    if (pgDocumentsEnabled()) {
      await upsertDocument("certificates", certificate.certificateId, certificate as unknown as Record<string, unknown>);
    } else {
      await upsertCertificateInDb(certificate as unknown as Record<string, unknown>);
    }
  } catch (error) {
    console.error("Error issuing certificate in DB:", error);
    return { success: false, error: "Failed to write the certificate." };
  }
  invalidateCertificateCache();

  try {
    const spreadsheetId = getSettingsSpreadsheetId();
    await readCertificateRows(spreadsheetId); // ensures the tab exists
    await addSheetRow(CERTIFICATES_TAB, serializeCertificate(certificate), spreadsheetId);
  } catch (error) {
    console.error("Failed to back up certificate to Sheets (saved in DB):", error);
  }

  return { success: true, certificate };
}

/** Revokes an active certificate in place; the historic row is preserved. */
export async function revokeCertificate(
  certificateId: string,
  revokedBy: string,
): Promise<{ success: true } | { success: false; error: string }> {
  const targetId = certificateId.trim();
  if (!targetId) return { success: false, error: "Missing certificate id." };

  const all = await getAllCertificatesCached();
  const currentCert = all.find((c) => c.certificateId === targetId);
  if (!currentCert) return { success: false, error: "Certificate not found." };
  if (String(currentCert.status || "").trim().toLowerCase() === "revoked") {
    return { success: true };
  }

  // Keep a revoker audit trail in the IssuedBy column? No — preserve the
  // original issuer; revocation is an append-only fact for ActivityLog.
  void revokedBy;
  const updated: Certificate = { ...currentCert, status: "revoked" };

  // DB first (primary), Sheets backup best-effort.
  try {
    if (pgDocumentsEnabled()) {
      await upsertDocument("certificates", updated.certificateId, updated as unknown as Record<string, unknown>);
    } else {
      await upsertCertificateInDb(updated as unknown as Record<string, unknown>);
    }
  } catch (error) {
    console.error("Error revoking certificate in DB:", error);
    return { success: false, error: "Failed to revoke the certificate." };
  }
  invalidateCertificateCache();

  try {
    const spreadsheetId = getSettingsSpreadsheetId();
    const rows = await readCertificateRows(spreadsheetId);
    const rowIdx = rows.findIndex((row, idx) => idx >= 1 && String(row[0] || "").trim() === targetId);
    if (rowIdx !== -1) {
      const sheets = await getAuthClient();
      const sheetRow = rowIdx + 1;
      await sheets.spreadsheets.values.update({
        spreadsheetId,
        range: `'${CERTIFICATES_TAB}'!A${sheetRow}:K${sheetRow}`,
        valueInputOption: "USER_ENTERED",
        requestBody: { values: [serializeCertificate(updated).map((c) => asSheetText(String(c ?? "")))] },
      });
    }
  } catch (error) {
    console.error("Failed to back up revocation to Sheets (revoked in DB):", error);
  }

  return { success: true };
}

/** Convenience guard used by actions/reporting. */
export async function hasActiveCertificate(
  nationalId: string,
  course: string,
  round: string,
): Promise<boolean> {
  const existing = await getCertificatesForStudent(nationalId);
  return Boolean(findActiveCertificate(existing, { nationalId, course, round }));
}
