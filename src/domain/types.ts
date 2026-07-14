import { z } from "zod";
import { PROJECT_PHASES } from "./state-machine";

/** Configurable safety & cost limits. Defaults are conservative on purpose. */
export const limitsSchema = z.object({
  maxIterations: z.number().int().positive().default(12),
  maxAgentTurnsPerRun: z.number().int().positive().default(30),
  maxRuntimeMinutes: z.number().int().positive().default(480),
  maxConsecutiveSameFailure: z.number().int().positive().default(3),
  maxConcurrentAgents: z.number().int().positive().default(1),
  maxFilesChangedPerTask: z.number().int().positive().default(50),
  maxCommandRuntimeMinutes: z.number().int().positive().default(20),
  maxLogSizeMb: z.number().int().positive().default(100),
  maxEstimatedCostUsd: z.number().positive().default(25),
});
export type Limits = z.infer<typeof limitsSchema>;

export const DEFAULT_LIMITS: Limits = limitsSchema.parse({});

export const autonomyModeSchema = z.enum(["supervised", "autonomous"]);
export type AutonomyMode = z.infer<typeof autonomyModeSchema>;

export const projectPhaseSchema = z.enum(PROJECT_PHASES);

/** Input required to create a new project. */
export const createProjectInputSchema = z.object({
  name: z.string().min(1).max(120),
  description: z.string().min(10),
  preferredStack: z.string().optional(),
  autonomyMode: autonomyModeSchema.default("autonomous"),
  limits: limitsSchema.partial().optional(),
  allowDeploy: z.boolean().default(false),
  integrations: z.array(z.string()).default([]),
});
export type CreateProjectInput = z.infer<typeof createProjectInputSchema>;

/** Persisted project record (the SQLite row, deserialized). */
export interface Project {
  id: string;
  name: string;
  description: string;
  preferredStack: string | null;
  autonomyMode: AutonomyMode;
  allowDeploy: boolean;
  integrations: string[];
  phase: (typeof PROJECT_PHASES)[number];
  limits: Limits;
  iterationCount: number;
  estimatedCostUsd: number;
  workspacePath: string;
  localUrl: string | null;
  lastError: string | null;
  createdAt: number;
  updatedAt: number;
}

/** Append-only event-log entry. */
export interface ProjectEvent {
  id: number;
  projectId: string;
  type: string;
  phaseFrom: string | null;
  phaseTo: string | null;
  message: string;
  data: unknown;
  createdAt: number;
}
