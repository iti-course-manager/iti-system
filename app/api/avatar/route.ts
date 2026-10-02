import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getSystemUsers } from "@/lib/users";
import { removeAvatar, saveAvatarUpload } from "@/lib/avatars";

const STAFF_MANAGERS = ["admin", "system_admin"];

export async function POST(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }
  const selfEmail = session.user.email.toLowerCase().trim();

  const form = await req.formData();
  const targetEmail = String(form.get("email") || selfEmail).toLowerCase().trim();
  const isSelf = targetEmail === selfEmail;
  if (!isSelf && !STAFF_MANAGERS.includes(session.user.role)) {
    return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
  }

  // Support removal through the same endpoint.
  if (String(form.get("action") || "") === "remove") {
    const result = await removeAvatar(targetEmail);
    if (!result.success) {
      return NextResponse.json({ success: false, error: result.error }, { status: 400 });
    }
    return NextResponse.json({ success: true });
  }

  const file = form.get("photo");
  if (!(file instanceof File) || file.size === 0) {
    return NextResponse.json({ success: false, error: "No photo uploaded" }, { status: 400 });
  }

  const users = await getSystemUsers();
  if (!users.some((u) => u.email === targetEmail)) {
    return NextResponse.json({ success: false, error: "Account not found" }, { status: 404 });
  }

  const buf = Buffer.from(await file.arrayBuffer());
  const result = await saveAvatarUpload(targetEmail, buf, file.type);
  if (!result.success) {
    return NextResponse.json({ success: false, error: result.error }, { status: 400 });
  }
  return NextResponse.json({ success: true, url: `/api/avatar/${result.token}` });
}
