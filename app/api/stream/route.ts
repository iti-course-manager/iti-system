import { NextRequest } from "next/server";
import { emitter } from "@/lib/emitter";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const stream = new ReadableStream({
    start(controller) {
      // Send an initial ping to establish connection
      controller.enqueue('data: {"ping":true}\n\n');

      // Periodic keep-alive so proxies/tunnels with idle timeouts don't
      // silently tear down the classroom sync stream.
      const keepAlive = setInterval(() => {
        controller.enqueue('data: {"ping":true}\n\n');
      }, 25_000);

      const onSyncUpdate = (data: { roundName: string; rowNumber: number; data: unknown }) => {
        controller.enqueue(`data: ${JSON.stringify(data)}\n\n`);
      };

      const onDashboardUpdate = (data: { scope: string; at: number }) => {
        controller.enqueue(`data: ${JSON.stringify({ dashboard: true, ...data })}\n\n`);
      };

      emitter.on('sync-update', onSyncUpdate);
      emitter.on('dashboard-update', onDashboardUpdate);

      request.signal.addEventListener('abort', () => {
        clearInterval(keepAlive);
        emitter.off('sync-update', onSyncUpdate);
        emitter.off('dashboard-update', onDashboardUpdate);
        controller.close();
      });
    }
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive',
    },
  });
}