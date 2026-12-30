import { NextRequest } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { emitter } from "@/lib/emitter";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user || !session.user.role) {
    return new Response("Unauthorized", { status: 401 });
  }

  // Direct browser navigation (not EventSource) would "download" an endless
  // text/event-stream. Return a small HTML hint instead.
  const accept = request.headers.get("accept") || "";
  if (!accept.includes("text/event-stream")) {
    return new Response(
      "<!doctype html><meta charset='utf-8'><title>SSE stream</title><body style='font-family:system-ui;padding:24px;background:#111;color:#eee'><h3>/api/stream</h3><p>This is a Server-Sent Events endpoint used by the app for live updates. Open the dashboard; do not download this URL directly.</p></body>",
      { status: 200, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } },
    );
  }

  const isAdmin = ["admin", "system_admin"].includes(session.user.role);
  const allowedRounds = new Set(session.user.assignedRounds ?? []);

  let cleanup: (() => void) | null = null;

  const stream = new ReadableStream({
    start(controller) {
      let closed = false;
      const safeEnqueue = (chunk: string) => {
        if (closed) return;
        try {
          controller.enqueue(chunk);
        } catch {
          cleanup?.();
        }
      };

      safeEnqueue('data: {"ping":true}\n\n');

      const MAX_STREAM_MS = 5 * 60_000;
      const keepAlive = setInterval(() => {
        safeEnqueue('data: {"ping":true}\n\n');
      }, 25_000);
      const maxLifetime = setTimeout(() => {
        cleanup?.();
      }, MAX_STREAM_MS);

      const onSyncUpdate = (data: { roundName: string; rowNumber: number; data: unknown }) => {
        if (!isAdmin && !allowedRounds.has(data.roundName)) return;
        safeEnqueue(`data: ${JSON.stringify(data)}\n\n`);
      };

      const onDashboardUpdate = (data: { scope: string; at: number }) => {
        safeEnqueue(`data: ${JSON.stringify({ dashboard: true, ...data })}\n\n`);
      };

      const onAnnouncement = () => {
        safeEnqueue(`data: ${JSON.stringify({ type: "announcement" })}\n\n`);
      };

      const onChatMessage = (data: { channelId: string; messageId: string; at: string }) => {
        safeEnqueue(`data: ${JSON.stringify({ type: "chat-message", at: data.at })}\n\n`);
      };

      emitter.on("sync-update", onSyncUpdate);
      emitter.on("dashboard-update", onDashboardUpdate);
      emitter.on("announcement:new", onAnnouncement);
      emitter.on("announcement:update", onAnnouncement);
      emitter.on("chat:message", onChatMessage);

      const onClose = () => {
        cleanup?.();
      };
      request.signal.addEventListener("abort", onClose);

      cleanup = () => {
        if (closed) return;
        closed = true;
        clearInterval(keepAlive);
        clearTimeout(maxLifetime);
        emitter.off("sync-update", onSyncUpdate);
        emitter.off("dashboard-update", onDashboardUpdate);
        emitter.off("announcement:new", onAnnouncement);
        emitter.off("announcement:update", onAnnouncement);
        emitter.off("chat:message", onChatMessage);
        try {
          controller.close();
        } catch {
          // Already closed
        }
      };
    },
    cancel() {
      cleanup?.();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
