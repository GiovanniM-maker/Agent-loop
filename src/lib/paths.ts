import path from "node:path";

/**
 * Workspace path containment.
 *
 * Every file operation an agent performs must resolve to a location *inside*
 * its own workspace. This module is the single chokepoint that enforces that
 * invariant and defeats path-traversal attempts (`../`, absolute escapes,
 * symlink-style prefixes, etc.).
 */

export class PathTraversalError extends Error {
  constructor(
    public readonly requested: string,
    public readonly root: string,
  ) {
    super(`Path escapes workspace root: ${requested} is not within ${root}`);
    this.name = "PathTraversalError";
  }
}

/** Normalize a root to an absolute, resolved path. */
export function resolveRoot(root: string): string {
  return path.resolve(root);
}

/**
 * Returns true if `candidate` resolves to a location within `root`
 * (inclusive of `root` itself).
 */
export function isWithin(root: string, candidate: string): boolean {
  const resolvedRoot = path.resolve(root);
  const resolvedCandidate = path.resolve(resolvedRoot, candidate);
  if (resolvedCandidate === resolvedRoot) return true;
  const rel = path.relative(resolvedRoot, resolvedCandidate);
  return rel !== "" && !rel.startsWith("..") && !path.isAbsolute(rel);
}

/**
 * Resolve `candidate` against `root` and assert containment. Returns the
 * absolute, safe path. Throws `PathTraversalError` on escape.
 *
 * `candidate` may be relative (resolved against root) or absolute (must still
 * fall within root).
 */
export function safeResolve(root: string, candidate: string): string {
  const resolvedRoot = path.resolve(root);
  const resolvedCandidate = path.isAbsolute(candidate)
    ? path.resolve(candidate)
    : path.resolve(resolvedRoot, candidate);
  if (!isWithin(resolvedRoot, resolvedCandidate)) {
    throw new PathTraversalError(candidate, resolvedRoot);
  }
  return resolvedCandidate;
}

/** Build the absolute workspace directory for a given project id + root. */
export function workspacePathFor(workspacesRoot: string, projectId: string): string {
  // Project ids are validated elsewhere; still guard against injection here.
  if (!/^[A-Za-z0-9_-]+$/.test(projectId)) {
    throw new Error(`Illegal project id for path construction: ${projectId}`);
  }
  return path.join(path.resolve(workspacesRoot), projectId);
}
