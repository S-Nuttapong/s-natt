import { normal, rng } from '../lib/random';

/**
 * Where every dot goes in each of the seven pictures. Pure maths, no canvas, so it can be tested.
 */
export type Scene = 'name' | 'signal' | 'thai' | 'shed' | 'tail' | 'gate' | 'land';

export interface Spot {
  x: number;
  y: number;
  /** Orange instead of ink. */
  hot: boolean;
}

export interface Area {
  width: number;
  height: number;
  /** The words sit to the left of the picture, not under it. */
  beside: boolean;
}

/** The pixels of a drawn word, and where its last letter starts. */
export interface Ink {
  width: number;
  height: number;
  points: [number, number][];
  lastLetter: number;
}

/** Keeps a whole dot inside the canvas. */
const EDGE = 4;

const inside = (v: number, size: number): number => Math.min(size - EDGE, Math.max(EDGE, v));

/** The part of the canvas a picture is drawn in. */
export function frame({ width, height, beside }: Area) {
  return beside
    ? { x: width * 0.47, y: height * 0.14, w: width * 0.48, h: height * 0.72 }
    : { x: width * 0.06, y: height * 0.1, w: width * 0.88, h: height * 0.86 };
}

/** Turns "this far across, this far down" into a spot on the canvas. */
function placer(area: Area) {
  const f = frame(area);
  return (across: number, down: number, hot = false): Spot => ({
    x: inside(f.x + across * f.w, area.width),
    y: inside(f.y + down * f.h, area.height),
    hot,
  });
}

type Draw = (n: number, area: Area) => Spot[];

const fill = (n: number, spot: (i: number) => Spot): Spot[] => Array.from({ length: n }, (_, i) => spot(i));

/** Dots anywhere on the canvas: how the page starts. */
export const noise: Draw = (n, { width, height }) => {
  const u = rng(4);
  return fill(n, () => ({ x: inside(width * u(), width), y: inside(height * u(), height), hot: false }));
};

/** An orange wave in black noise. */
const signal: Draw = (n, area) => {
  const u = rng(4);
  const at = placer(area);
  const wave = n * 0.6;
  return fill(n, (i) => {
    if (i < wave) {
      const a = i / wave;
      return at(a, 0.5 - 0.34 * Math.sin(a * 6 * Math.PI) * Math.sin(a * Math.PI) + (u() - 0.5) * 0.02, true);
    }
    // Draw again when a dot would leave the picture, so none pile up along its edge.
    let down = 0.5 + normal(u) * 0.2;
    while (down < -0.08 || down > 1.08) down = 0.5 + normal(u) * 0.2;
    return at(u(), down);
  });
};

/** A tidy block of code people use, and the pile that fell off it. */
const shed: Draw = (n, area) => {
  const u = rng(4);
  const at = placer(area);
  const kept = Math.floor(n * 0.62);
  const columns = Math.ceil(Math.sqrt(kept * 1.7));
  const rows = Math.ceil(kept / columns);
  return fill(n, (i) => {
    if (i < kept) return at(0.14 + ((i % columns) / columns) * 0.72, (Math.floor(i / columns) / rows) * 0.52);
    // Draw again past the width of the block, so no strays run along the floor.
    let off = normal(u) * 0.17;
    while (Math.abs(off) > 0.36) off = normal(u) * 0.17;
    return at(0.5 + off, 1 - u() * 0.24 * Math.exp(-off * off * 14), true);
  });
};

/** Quick visits stacked high, slow ones in a long orange tail. A sketch, not measured data. */
const tail: Draw = (n, area) => {
  const u = rng(4);
  const at = placer(area);
  const bars = 46;
  const tailFrom = 17;
  /** From this bar on it's the slowest tenth of the dots. */
  const slowest = 21;
  const heights = Array.from({ length: bars }, (_, i) => {
    const x = (i + 0.6) / 9;
    return Math.exp(-(Math.log(x) ** 2) / 0.5) / x + (i >= tailFrom ? 0.05 * (1 - i / 70) : 0);
  });
  const total = heights.reduce((a, b) => a + b);
  const tallest = (Math.max(...heights) / total) * n;
  const spots: Spot[] = [];
  heights.forEach((height, bar) => {
    const dots = Math.round((height / total) * n);
    for (let j = 0; j < dots && spots.length < n; j++) spots.push(at(bar / bars, 1 - (j / tallest) * 0.96, bar >= slowest));
  });
  // Rounding leaves a few over. They join the tail.
  while (spots.length < n) spots.push(at((slowest + u() * 24) / bars, 1 - u() * 0.05, true));
  return spots;
};

/** A crowd meets a gate and leaves in three lanes. Only the thin orange one reaches the agent. */
const gate: Draw = (n, area) => {
  const u = rng(4);
  const at = placer(area);
  const lane = (down: number, thick: number, hot = false) => at(0.5 + u() * 0.5, down + (u() - 0.5) * thick, hot);
  return fill(n, (i) => {
    const part = i / n;
    if (part < 0.42) {
      const across = u() * 0.4;
      return at(across, 0.5 + (u() - 0.5) * (1 - across * 2) * 0.95);
    }
    if (part < 0.5) return at(0.45 + (u() - 0.5) * 0.012, u());
    if (part < 0.78) return lane(0.16, 0.13);
    if (part < 0.86) return lane(0.5, 0.05, true);
    return lane(0.84, 0.08);
  });
};

/** Open land, with orange on the high ground. */
const land: Draw = (n, area) => {
  const at = placer(area);
  const rows = 24;
  const columns = Math.ceil(n / rows);
  return fill(n, (i) => {
    const row = Math.floor(i / columns);
    const across = (i % columns) / columns;
    const high = 0.5 + 0.5 * Math.sin(across * 6.3 + row * 0.28) * Math.cos(across * 2.7 - row * 0.21 + 1);
    return at(across, 0.3 + (row / rows) * 0.68 - high * 0.26, high > 0.86);
  });
};

export const shapes = { signal, shed, tail, gate, land };

/** Spreads the dots evenly over a word, with its last letter in orange. */
export function word(n: number, area: Area, ink: Ink): Spot[] {
  const u = rng(4);
  const f = frame(area);
  const k = Math.min(f.w / ink.width, f.h / ink.height);
  const left = f.x + (f.w - ink.width * k) / 2;
  const top = f.y + (f.h - ink.height * k) / 2;
  const all = ink.points.length;
  return fill(n, (i) => {
    const [x, y] = ink.points[Math.floor(((i + u()) / n) * all) % all] ?? [ink.width / 2, ink.height / 2];
    return {
      x: inside(left + (x + (u() - 0.5) * 2) * k, area.width),
      y: inside(top + (y + (u() - 0.5) * 2) * k, area.height),
      hot: x >= ink.lastLetter,
    };
  });
}
