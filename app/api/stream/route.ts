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

      const keepAlive = setInterval(() => {
        safeEnqueue('data: {"ping":true}\n\n');
      }, 25_000);

      const onSyncUpdate = (data: { roundName: string; rowNumber: number; data: unknown }) => {
        if (!isAdmin && !allowedRounds.has(data.roundName)) return;
        safeEnqueue(`data: ${JSON.stringify(data)}\n\n`);
      };

      const onDashboardUpdate = (data: { scope: string; at: number }) => {
        safeEnqueue(`data: ${JSON.stringify({ dashboard: true, ...data })}\n\n`);
      };

      cleanup = () => {
        if (closed) return;
        closed = true;
        clearInterval(keepAlive);
        emitter.off("sync-update", onSyncUpdate);
        emitter.off("dashboard-update", onDashboardUpdate);
        try {
          controller.close();
        } catch {
          // Already closed
        }
      };

      emitter.on("sync-update", onSyncUpdate);
      emitter.on("dashboard-update", onDashboardUpdate);
      request.signal.addEventListener("abort", () => cleanup?.());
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