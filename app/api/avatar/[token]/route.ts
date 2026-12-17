import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { contentTypeForToken, isAvatarToken, readAvatarFile } from "@/lib/avatars";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    return new Response("Unauthorized", { status: 401 });
  }

  const { token } = await params;
  if (!isAvatarToken(token)) {
    return new Response("Not found", { status: 404 });
  }

  const bytes = await readAvatarFile(token);
  if (!bytes) {
    return new Response("Not found", { status: 404 });
  }

  const body = new Uint8Array(bytes);
  return new Response(body, {
    headers: {
      "Content-Type": contentTypeForToken(token),
      "Cache-Control": "private, max-age=86400",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
