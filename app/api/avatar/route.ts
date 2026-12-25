import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getSystemUsers } from "@/lib/users";
import { AVATAR_MAX_BYTES, removeAvatar, saveAvatarUpload } from "@/lib/avatars";
import { logActivity } from "@/lib/activityLogStore";

export async function POST(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }
  const selfEmail = session.user.email.toLowerCase().trim();

  const contentLength = Number(req.headers.get("content-length") || 0);
  if (contentLength > AVATAR_MAX_BYTES + 256 * 1024) {
    return NextResponse.json(
      { success: false, error: "Image exceeds 2MB limit" },
      { status: 413 },
    );
  }

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json(
      { success: false, error: "Invalid multipart form data" },
      { status: 400 },
    );
  }
  const targetEmail = String(form.get("email") || selfEmail).toLowerCase().trim();
  const isSelf = targetEmail === selfEmail;
  if (!isSelf && session.user.role !== "system_admin") {
    return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
  }

  const users = await getSystemUsers();
  const targetUser = users.find((u) => u.email === targetEmail);
  if (!targetUser) {
    return NextResponse.json({ success: false, error: "Account not found" }, { status: 404 });
  }

  // Support removal through the same endpoint.
  if (String(form.get("action") || "") === "remove") {
    const result = await removeAvatar(targetEmail);
    if (!result.success) {
      return NextResponse.json({ success: false, error: result.error }, { status: 400 });
    }
    try {
      await logActivity({
        actor: session.user.email || "",
        action: "avatar-change",
        round: "",
        detail: `${isSelf ? "Removed own profile photo" : `Removed profile photo for ${targetEmail}`}`,
      });
    } catch (e) { console.error("avatar log failed:", e); }
    return NextResponse.json({ success: true });
  }

  const file = form.get("photo");
  if (!(file instanceof File) || file.size === 0) {
    return NextResponse.json({ success: false, error: "No photo uploaded" }, { status: 400 });
  }
  if (file.size > AVATAR_MAX_BYTES) {
    return NextResponse.json(
      { success: false, error: "Image exceeds 2MB limit" },
      { status: 413 },
    );
  }

  const buf = Buffer.from(await file.arrayBuffer());
  const result = await saveAvatarUpload(targetEmail, buf, file.type);
  if (!result.success) {
    return NextResponse.json({ success: false, error: result.error }, { status: 400 });
  }
  try {
    await logActivity({
      actor: session.user.email || "",
      action: "avatar-change",
      round: "",
      detail: `${isSelf ? "Updated own profile photo" : `Updated profile photo for ${targetEmail}`}`,
    });
  } catch (e) { console.error("avatar log failed:", e); }
  return NextResponse.json({ success: true, url: `/api/avatar/${result.token}`, token: result.token });
}
