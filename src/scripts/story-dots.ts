import type { Spot } from './story-shapes';

/** One dot: where it is, how fast it moves, and where it's going. */
export interface Dot extends Spot {
  vx: number;
  vy: number;
  toX: number;
  toY: number;
  /** Steps to wait before setting off, so they don't all leave at once. */
  wait: number;
}

export interface Mouse {
  x: number;
  y: number;
}

/** How far the mouse pushes, in pixels. */
const REACH = 80;
/** Pixels a step. Below this nobody can see a dot move. */
const STILL = 0.05;

export const toDot = (s: Spot): Dot => ({ ...s, vx: 0, vy: 0, toX: s.x, toY: s.y, wait: 0 });

/** Gives every dot a new place to go. */
export function send(dots: Dot[], spots: Spot[], wait: () => number): void {
  dots.forEach((d, i) => {
    const s = spots[i];
    if (!s) return;
    d.toX = s.x;
    d.toY = s.y;
    d.hot = s.hot;
    d.wait = wait();
  });
}

/** Puts every dot where it was going. */
export function finish(dots: Dot[]): void {
  for (const d of dots) {
    d.x = d.toX;
    d.y = d.toY;
    d.vx = d.vy = d.wait = 0;
  }
}

/** Moves every dot by one sixtieth of a second. False when they have all come to rest. */
export function step(dots: Dot[], mouse: Mouse | undefined): boolean {
  let moving = false;
  for (const d of dots) {
    if (d.wait > 0) {
      d.wait--;
      moving = true;
      continue;
    }
    d.vx = (d.vx + (d.toX - d.x) * 0.035) * 0.8;
    d.vy = (d.vy + (d.toY - d.y) * 0.035) * 0.8;
    if (mouse) {
      const dx = d.x - mouse.x;
      const dy = d.y - mouse.y;
      const near = (dx * dx + dy * dy) / (REACH * REACH);
      if (near < 1) {
        const push = ((1 - near) * 3.2) / (Math.hypot(dx, dy) + 1);
        d.vx += dx * push;
        d.vy += dy * push;
      }
    }
    d.x += d.vx;
    d.y += d.vy;
    if (Math.abs(d.vx) + Math.abs(d.vy) > STILL) moving = true;
  }
  return moving;
}

/** Draws all the dots: one path for ink, one for orange. */
export function paint(pen: CanvasRenderingContext2D, dots: Dot[], width: number, height: number, ink: string, hot: string): void {
  pen.clearRect(0, 0, width, height);
  const r = Math.max(1.7, Math.min(width, 1400) / 470);
  for (const orange of [false, true]) {
    pen.fillStyle = orange ? hot : ink;
    pen.beginPath();
    for (const d of dots) {
      if (d.hot !== orange) continue;
      pen.moveTo(d.x + r, d.y);
      pen.arc(d.x, d.y, r, 0, 2 * Math.PI);
    }
    pen.fill();
  }
}
