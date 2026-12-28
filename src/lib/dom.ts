export const calm = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;

export const escapeHtml = (s: string): string => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export const number = (n: number): string => n.toLocaleString('en');

/** Finds one element or fails loudly, so a renamed id can't break a demo quietly. */
export function find<T extends Element = HTMLElement>(selector: string, root: ParentNode = document): T {
  const el = root.querySelector<T>(selector);
  if (!el) throw new Error(`Missing element: ${selector}`);
  return el;
}

export const findAll = <T extends Element = HTMLElement>(selector: string, root: ParentNode = document): T[] => [...root.querySelectorAll<T>(selector)];

/** Runs a demo on every element that asks for it. */
export const mountAll = (name: string, mount: (el: HTMLElement) => void): void => findAll(`[data-demo="${name}"]`).forEach(mount);
