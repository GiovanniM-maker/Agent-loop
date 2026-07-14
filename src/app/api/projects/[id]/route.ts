import { NextResponse } from "next/server";
import { getProjectDetail } from "@/lib/projects-service";
import { isRunning } from "@/lib/runner";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const detail = await getProjectDetail(id);
  if (!detail) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json({ ...detail, running: isRunning(id) });
}
