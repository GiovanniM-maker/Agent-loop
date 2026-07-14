"use client";

import { useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { PhaseBadge } from "@/components/PhaseBadge";

interface Detail {
  project: {
    id: string;
    name: string;
    description: string;
    phase: string;
    iterationCount: number;
    estimatedCostUsd: number;
    localUrl: string | null;
    lastError: string | null;
    workspacePath: string;
  };
  tasks: { taskId: string; title: string; status: string; kind: string; attempts: number }[];
  usage: { totalCostUsd: number; inputTokens: number; outputTokens: number; estimated: boolean };
  plan: { summary?: string; architecture?: { stack: string[] } } | null;
  review: { approved: boolean; score: number } | null;
  testResults: { command: string; passed: boolean; exitCode: number | null }[] | null;
  running: boolean;
}

interface LogLine {
  type: string;
  message: string;
  phaseTo?: string | null;
  at: number;
}

export default function ProjectPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const [detail, setDetail] = useState<Detail | null>(null);
  const [logs, setLogs] = useState<LogLine[]>([]);
  const logRef = useRef<HTMLDivElement>(null);

  async function refresh() {
    const res = await fetch(`/api/projects/${id}`, { cache: "no-store" });
    if (res.ok) setDetail(await res.json());
  }

  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 2500);
    const es = new EventSource(`/api/projects/${id}/logs`);
    es.addEventListener("event", (e) => {
      const line = JSON.parse((e as MessageEvent).data) as LogLine;
      setLogs((prev) => [...prev.slice(-500), line]);
    });
    return () => {
      clearInterval(t);
      es.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight });
  }, [logs]);

  async function act(action: string) {
    await fetch(`/api/projects/${id}/actions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    refresh();
  }

  if (!detail) return <p className="text-muted">Loading…</p>;
  const p = detail.project;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link href="/" className="text-sm">← All projects</Link>
          <h1 className="mt-1 text-2xl font-semibold">{p.name}</h1>
          <div className="mt-1 flex items-center gap-3">
            <PhaseBadge phase={p.phase} />
            {detail.running && <span className="text-xs text-emerald-400">● running</span>}
          </div>
        </div>
        <div className="flex gap-2">
          <button onClick={() => act("resume")} className="rounded-md bg-accent px-3 py-2 text-sm text-black">
            {p.phase === "blocked" || p.phase === "created" ? "Start / Resume" : "Resume"}
          </button>
          <button onClick={() => act("stop")} className="rounded-md border border-white/15 px-3 py-2 text-sm">
            Stop
          </button>
        </div>
      </div>

      {p.lastError && (
        <div className="rounded-md border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
          {p.lastError}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <section className="space-y-4 lg:col-span-2">
          <Panel title="Live activity">
            <div ref={logRef} className="max-h-96 overflow-auto rounded-md bg-black/40 p-3 font-mono text-xs">
              {logs.length === 0 && <p className="text-muted">Waiting for events…</p>}
              {logs.map((l, i) => (
                <div key={i} className="whitespace-pre-wrap">
                  <span className="text-muted">{new Date(l.at).toLocaleTimeString()} </span>
                  <span className="text-accent">[{l.type}]</span> {l.message}
                  {l.phaseTo ? ` → ${l.phaseTo}` : ""}
                </div>
              ))}
            </div>
          </Panel>

          <Panel title={`Tasks (${detail.tasks.filter((t) => t.status === "completed").length}/${detail.tasks.length})`}>
            <ul className="space-y-1 text-sm">
              {detail.tasks.map((t) => (
                <li key={t.taskId} className="flex items-center justify-between">
                  <span>
                    <span className="text-muted">{t.taskId}</span> {t.title}
                    {t.kind === "repair" && <span className="ml-2 text-xs text-orange-300">repair</span>}
                  </span>
                  <span className="text-xs text-muted">{t.status}{t.attempts ? ` · ${t.attempts} attempts` : ""}</span>
                </li>
              ))}
              {detail.tasks.length === 0 && <li className="text-muted">No tasks yet.</li>}
            </ul>
          </Panel>

          {detail.testResults && (
            <Panel title="Latest test results">
              <ul className="space-y-1 font-mono text-xs">
                {detail.testResults.map((r, i) => (
                  <li key={i}>
                    <span className={r.passed ? "text-emerald-400" : "text-red-400"}>{r.passed ? "PASS" : "FAIL"}</span>{" "}
                    {r.command} (exit {r.exitCode ?? "—"})
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </section>

        <aside className="space-y-4">
          <Panel title="Overview">
            <dl className="space-y-2 text-sm">
              <Row k="Iterations" v={String(p.iterationCount)} />
              <Row k="Est. cost" v={`$${detail.usage.totalCostUsd.toFixed(4)}${detail.usage.estimated ? " (est)" : ""}`} />
              <Row k="Tokens in/out" v={`${detail.usage.inputTokens}/${detail.usage.outputTokens}`} />
              <Row k="Local URL" v={p.localUrl ?? "—"} />
              <Row k="Review" v={detail.review ? `${detail.review.approved ? "approved" : "rejected"} (${detail.review.score})` : "—"} />
            </dl>
          </Panel>
          {detail.plan && (
            <Panel title="Plan">
              <p className="text-sm text-muted">{detail.plan.summary}</p>
              {detail.plan.architecture?.stack && (
                <div className="mt-2 flex flex-wrap gap-1">
                  {detail.plan.architecture.stack.map((s) => (
                    <span key={s} className="rounded bg-white/10 px-2 py-0.5 text-xs">{s}</span>
                  ))}
                </div>
              )}
            </Panel>
          )}
          <Panel title="Workspace">
            <code className="block break-all text-xs text-muted">{p.workspacePath}</code>
          </Panel>
        </aside>
      </div>
    </div>
  );
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-white/10 bg-panel p-4">
      <h2 className="mb-3 text-sm font-semibold text-muted">{title}</h2>
      {children}
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-muted">{k}</dt>
      <dd className="text-right">{v}</dd>
    </div>
  );
}
