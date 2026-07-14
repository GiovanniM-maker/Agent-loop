import { NextResponse } from "next/server";
import { getProject } from "@/db/repo";
import { isRunning, startRun, stopRun } from "@/lib/runner";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const project = getProject(id);
  if (!project) return NextResponse.json({ error: "not found" }, { status: 404 });

  let action: string;
  try {
    action = String((await req.json())?.action ?? "");
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  switch (action) {
    case "start":
    case "resume": {
      const res = startRun(id);
      return NextResponse.json({ ok: res.started, reason: res.reason, running: isRunning(id) });
    }
    case "stop": {
      const res = stopRun(id);
      return NextResponse.json({ ok: res.stopped, reason: res.reason });
    }
    default:
      return NextResponse.json({ error: `unknown action: ${action}` }, { status: 400 });
  }
}
