import { NextRequest } from "next/server";
import { emitter } from "@/lib/emitter";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const stream = new ReadableStream({
    start(controller) {
      // Send an initial ping to establish connection
      controller.enqueue('data: {"ping":true}\n\n');

      const onSyncUpdate = (data: { roundName: string; rowNumber: number; data: unknown }) => {
        controller.enqueue(`data: ${JSON.stringify(data)}\n\n`);
      };

      emitter.on('sync-update', onSyncUpdate);

      request.signal.addEventListener('abort', () => {
        emitter.off('sync-update', onSyncUpdate);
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
