import { ran, type ToolId } from '../lib/count';

/** Counts one use per burst of changes, so dragging a slider or holding a key counts once. */
export function counter(tool: ToolId): () => void {
  let last = -Infinity;
  return () => {
    const now = performance.now();
    if (now - last > 1000) ran(tool);
    last = now;
  };
}

/** Tells screen readers the result once the visitor pauses, not on every step. Pass 'innerHTML' only for escaped text. */
export function speaker(el: HTMLElement, as: 'textContent' | 'innerHTML' = 'textContent'): (text: string) => void {
  let timer = 0;
  return (text) => {
    clearTimeout(timer);
    timer = window.setTimeout(() => (el[as] = text), 700);
  };
}

/** The value of a number box, or NaN when it's empty or isn't a number. */
export const boxValue = (i: HTMLInputElement): number => (i.value.trim() === '' ? NaN : Number(i.value));

/** Marks the box that needs fixing, and clears the others. */
export const markBox = (boxes: HTMLInputElement[], wrong: number | undefined): void =>
  boxes.forEach((b, i) => (i === wrong ? b.setAttribute('aria-invalid', 'true') : b.removeAttribute('aria-invalid')));
