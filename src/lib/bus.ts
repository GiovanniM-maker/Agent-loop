import { EventEmitter } from "node:events";
import { appendEvent } from "@/db/repo";
import { redact, redactDeep } from "./secrets";

/**
 * In-process event bus + structured logger.
 *
 * Every meaningful thing that happens to a project is (a) persisted to the
 * append-only event log and (b) emitted on this bus so the dashboard's SSE
 * endpoint can stream it live. All strings/payloads are secret-redacted first.
 *
 * A module-level singleton survives Next.js hot-reloads via `globalThis`.
 */

export interface BusEvent {
  projectId: string;
  type: string;
  message: string;
  phaseFrom?: string | null;
  phaseTo?: string | null;
  data?: unknown;
  at: number;
}

const KEY = "__app_builder_bus__";

function getEmitter(): EventEmitter {
  const g = globalThis as unknown as Record<string, EventEmitter | undefined>;
  if (!g[KEY]) {
    const em = new EventEmitter();
    em.setMaxListeners(1000);
    g[KEY] = em;
  }
  return g[KEY]!;
}

export function emitEvent(evt: {
  projectId: string;
  type: string;
  message?: string;
  phaseFrom?: string | null;
  phaseTo?: string | null;
  data?: unknown;
  persist?: boolean;
}): BusEvent {
  const message = redact(evt.message ?? "");
  const data = evt.data === undefined ? undefined : redactDeep(evt.data);
  if (evt.persist !== false) {
    appendEvent({
      projectId: evt.projectId,
      type: evt.type,
      phaseFrom: evt.phaseFrom ?? null,
      phaseTo: evt.phaseTo ?? null,
      message,
      data,
    });
  }
  const busEvent: BusEvent = {
    projectId: evt.projectId,
    type: evt.type,
    message,
    phaseFrom: evt.phaseFrom ?? null,
    phaseTo: evt.phaseTo ?? null,
    data,
    at: Date.now(),
  };
  getEmitter().emit(evt.projectId, busEvent);
  getEmitter().emit("*", busEvent);
  return busEvent;
}

export function subscribe(projectId: string, listener: (e: BusEvent) => void): () => void {
  const em = getEmitter();
  em.on(projectId, listener);
  return () => em.off(projectId, listener);
}

/** Convenience log helper used throughout the orchestrator. */
export function log(projectId: string, message: string, data?: unknown): void {
  emitEvent({ projectId, type: "log", message, data });
}
