/**
 * Counts tool runs. Nothing here identifies a person: no cookies, no IDs, no typed text.
 * One small batch is sent when the visitor leaves. See /live/.
 */
import type { Runs, ToolId } from './counting/tools.ts';

export { TOOLS, type ToolId } from './counting/tools.ts';

const runs = new Map<ToolId, number>();

/** Call when a visitor uses a tool, not when the page sets it up. */
export function ran(tool: ToolId): void {
  runs.set(tool, (runs.get(tool) ?? 0) + 1);
}

/** Hands over the runs so far and starts again from nothing, so no run is sent twice. */
export const takeRuns = (): Runs => {
  const out = Object.fromEntries(runs) as Runs;
  runs.clear();
  return out;
};
