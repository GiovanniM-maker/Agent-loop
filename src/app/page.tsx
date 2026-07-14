"use client";

import { useEffect, useState } from "react";
import { PhaseBadge } from "@/components/PhaseBadge";

interface ProjectRow {
  id: string;
  name: string;
  phase: string;
  iterationCount: number;
  estimatedCostUsd: number;
  updatedAt: number;
}

export default function Dashboard() {
  const [projects, setProjects] = useState<ProjectRow[]>([]);
  const [showForm, setShowForm] = useState(false);

  async function refresh() {
    const res = await fetch("/api/projects", { cache: "no-store" });
    const data = await res.json();
    setProjects(data.projects ?? []);
  }

  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 3000);
    return () => clearInterval(t);
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Projects</h1>
        <button
          onClick={() => setShowForm((v) => !v)}
          className="rounded-md bg-accent px-4 py-2 text-sm font-medium text-black"
        >
          {showForm ? "Close" : "New project"}
        </button>
      </div>

      {showForm && <NewProjectForm onCreated={() => { setShowForm(false); refresh(); }} />}

      <div className="overflow-hidden rounded-lg border border-white/10">
        <table className="w-full text-sm">
          <thead className="bg-panel text-left text-muted">
            <tr>
              <th className="px-4 py-3">Name</th>
              <th className="px-4 py-3">Phase</th>
              <th className="px-4 py-3">Iterations</th>
              <th className="px-4 py-3">Est. cost</th>
              <th className="px-4 py-3"></th>
            </tr>
          </thead>
          <tbody>
            {projects.length === 0 && (
              <tr>
                <td className="px-4 py-6 text-muted" colSpan={5}>
                  No projects yet. Create one to start the pipeline.
                </td>
              </tr>
            )}
            {projects.map((p) => (
              <tr key={p.id} className="border-t border-white/5">
                <td className="px-4 py-3 font-medium">{p.name}</td>
                <td className="px-4 py-3"><PhaseBadge phase={p.phase} /></td>
                <td className="px-4 py-3">{p.iterationCount}</td>
                <td className="px-4 py-3">${p.estimatedCostUsd.toFixed(4)}</td>
                <td className="px-4 py-3 text-right">
                  <a href={`/projects/${p.id}`} className="text-sm">Open →</a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function NewProjectForm({ onCreated }: { onCreated: () => void }) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [preferredStack, setPreferredStack] = useState("");
  const [autonomyMode, setAutonomyMode] = useState("autonomous");
  const [maxIterations, setMaxIterations] = useState(8);
  const [maxEstimatedCostUsd, setMaxCost] = useState(15);
  const [allowDeploy, setAllowDeploy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await fetch("/api/projects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name,
        description,
        preferredStack: preferredStack || undefined,
        autonomyMode,
        allowDeploy,
        limits: { maxIterations, maxEstimatedCostUsd },
      }),
    });
    setBusy(false);
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(data.error ?? "Failed to create project");
      return;
    }
    onCreated();
  }

  return (
    <form onSubmit={submit} className="space-y-4 rounded-lg border border-white/10 bg-panel p-5">
      <div>
        <label className="block text-sm text-muted">Name</label>
        <input
          className="mt-1 w-full rounded-md border border-white/10 bg-surface px-3 py-2"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
        />
      </div>
      <div>
        <label className="block text-sm text-muted">Detailed description</label>
        <textarea
          className="mt-1 w-full rounded-md border border-white/10 bg-surface px-3 py-2"
          rows={4}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Create a local todo list with categories, due dates and end-to-end tests."
          required
        />
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-sm text-muted">Preferred stack (optional)</label>
          <input
            className="mt-1 w-full rounded-md border border-white/10 bg-surface px-3 py-2"
            value={preferredStack}
            onChange={(e) => setPreferredStack(e.target.value)}
            placeholder="Next.js"
          />
        </div>
        <div>
          <label className="block text-sm text-muted">Autonomy</label>
          <select
            className="mt-1 w-full rounded-md border border-white/10 bg-surface px-3 py-2"
            value={autonomyMode}
            onChange={(e) => setAutonomyMode(e.target.value)}
          >
            <option value="autonomous">Autonomous</option>
            <option value="supervised">Supervised</option>
          </select>
        </div>
        <div>
          <label className="block text-sm text-muted">Max iterations</label>
          <input
            type="number"
            min={1}
            className="mt-1 w-full rounded-md border border-white/10 bg-surface px-3 py-2"
            value={maxIterations}
            onChange={(e) => setMaxIterations(Number(e.target.value))}
          />
        </div>
        <div>
          <label className="block text-sm text-muted">Max cost (USD)</label>
          <input
            type="number"
            min={1}
            className="mt-1 w-full rounded-md border border-white/10 bg-surface px-3 py-2"
            value={maxEstimatedCostUsd}
            onChange={(e) => setMaxCost(Number(e.target.value))}
          />
        </div>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={allowDeploy} onChange={(e) => setAllowDeploy(e.target.checked)} />
        Authorize public deploy (still gated per-action)
      </label>
      {error && <p className="text-sm text-red-400">{error}</p>}
      <button disabled={busy} className="rounded-md bg-accent px-4 py-2 text-sm font-medium text-black disabled:opacity-60">
        {busy ? "Creating…" : "Create & start"}
      </button>
    </form>
  );
}
