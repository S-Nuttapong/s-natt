/** Finds the answers in a recorded run where the quote is real but the line doesn't answer the point. */
import type { PointRun } from './ask';
import { FITS } from './example';
import { findQuote, lineAt } from './quote';

export function wrongLines(points: PointRun[], have: string): number[] {
  return points.flatMap((p, i) => {
    const last = p.tries.at(-1);
    const at = last?.check === 'found' && p.point in FITS ? findQuote(last.quote ?? '', have) : undefined;
    return at && lineAt(have, at) !== FITS[p.point] ? [i + 1] : [];
  });
}

export function lesson(wrong: number[]): string {
  if (!wrong.length) return 'Read each line before you trust it.';
  if (wrong.length === 1) return `Look at point ${wrong[0]}. The line is real, but it doesn’t answer the point.`;
  return `Look at points ${wrong.slice(0, -1).join(', ')} and ${wrong.at(-1)}. The lines are real, but they don’t answer the point.`;
}
