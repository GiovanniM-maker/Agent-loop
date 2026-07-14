import { listEvents } from "@/db/repo";
import { subscribe, type BusEvent } from "@/lib/bus";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Server-Sent Events stream of a project's activity. On connect we replay the
 * persisted history, then push live events from the in-process bus.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    start(controller) {
      const send = (event: string, data: unknown) => {
        controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      };

      // Replay history first.
      for (const e of listEvents(id).slice(-200)) {
        send("event", {
          type: e.type,
          message: e.message,
          phaseFrom: e.phaseFrom,
          phaseTo: e.phaseTo,
          data: e.data,
          at: e.createdAt,
        });
      }
      send("ready", { at: Date.now() });

      const unsubscribe = subscribe(id, (evt: BusEvent) => {
        try {
          send("event", evt);
        } catch {
          // controller closed
        }
      });

      // Heartbeat to keep the connection alive through proxies.
      const heartbeat = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(`: ping\n\n`));
        } catch {
          clearInterval(heartbeat);
        }
      }, 15_000);

      const close = () => {
        clearInterval(heartbeat);
        unsubscribe();
        try {
          controller.close();
        } catch {
          // already closed
        }
      };
      req.signal.addEventListener("abort", close, { once: true });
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
