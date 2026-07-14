const PHASE_STYLE: Record<string, string> = {
  created: "bg-white/10 text-muted",
  preflight: "bg-sky-500/20 text-sky-300",
  planning: "bg-indigo-500/20 text-indigo-300",
  awaiting_requirements: "bg-amber-500/20 text-amber-300",
  scaffolding: "bg-cyan-500/20 text-cyan-300",
  implementing: "bg-blue-500/20 text-blue-300",
  testing: "bg-violet-500/20 text-violet-300",
  reviewing: "bg-fuchsia-500/20 text-fuchsia-300",
  fixing: "bg-orange-500/20 text-orange-300",
  completed: "bg-emerald-500/20 text-emerald-300",
  blocked: "bg-amber-600/25 text-amber-300",
  cancelled: "bg-white/10 text-muted",
  failed: "bg-red-500/20 text-red-300",
};

export function PhaseBadge({ phase }: { phase: string }) {
  return (
    <span
      data-testid="phase-badge"
      className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${PHASE_STYLE[phase] ?? "bg-white/10 text-muted"}`}
    >
      {phase}
    </span>
  );
}
