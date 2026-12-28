import type { Drawing, Mode, Point } from './types';
type Box = { l: number; r: number; t: number; b: number };
type Segment = [Point, Point];
type Arrow = { from: string; to: string; step?: number; pts: Point[]; end: string; cost: number; mark?: Point };
/**
 * Works out where boxes, lanes, arrows and step numbers go. Runs at build time, so the drawing needs no JavaScript.
 * Everything is in cells: a box at [1, 0] sits in the second column of the first row.
 */

/** Space left around a box inside its cell. system.css uses the same numbers. */
export const GAP = { wide: { x: 0.08, y: 0.18 }, phone: { x: 0.05, y: 0.17 } };
export const PHONE_COLS = 2;

export const shown = (system: Drawing, mode: Mode) => system.parts.filter((p) => p.in === 'both' || p.in === mode);

/** Places for one mode and one shape of screen. On a phone, each lane starts a new row and takes two boxes a row, in the order kept in phone.json. */
export function place(system: Drawing, mode: Mode, phone: boolean) {
  const parts = shown(system, mode);
  const at: Record<string, Point> = {};
  let lanes = system.lanes[mode];
  let cols = system.cols[mode];
  if (!phone) for (const p of parts) at[p.id] = mode === 'later' && p.then ? p.then : p.at;
  else {
    // arrange.mjs works out this order once. `null` leaves a gap.
    const order = system.phone[mode];
    let row = 0;
    cols = PHONE_COLS;
    lanes = lanes.map((lane, i) => {
      order[i]!.forEach((id, k) => id && (at[id] = [k % PHONE_COLS, row + Math.floor(k / PHONE_COLS)]));
      const rows = Math.ceil(order[i]!.length / PHONE_COLS);
      const box: [number, number, number, number] = [0, row, PHONE_COLS, rows];
      row += rows;
      return { ...lane, at: box };
    });
  }
  const rows = Math.max(...Object.values(at).map(([, r]) => r)) + 1;
  return { at, lanes, cols, rows };
}

const rect = ([c, r]: Point, { x, y }: typeof GAP.wide) => ({ l: c + x, r: c + 1 - x, t: r + y, b: r + 1 - y });
const SIDES: Record<string, (b: Box) => Point> = {
  l: (b) => [b.l, (b.t + b.b) / 2],
  r: (b) => [b.r, (b.t + b.b) / 2],
  t: (b) => [(b.l + b.r) / 2, b.t],
  b: (b) => [(b.l + b.r) / 2, b.b],
};
const OUT: Record<string, Point> = { l: [-1, 0], r: [1, 0], t: [0, -1], b: [0, 1] };
const EPS = 1e-6;
const near = (a: number, b: number) => Math.abs(a - b) < EPS;

const segments = (pts: Point[]): Segment[] => pts.slice(1).map((p, i) => [pts[i]!, p]);
const length = (pts: Point[]) => segments(pts).reduce((s, [a, b]) => s + Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]), 0);

/** True when a segment touches a box. */
function hits([a, b]: Segment, box: Box, slack = 0.02) {
  const [x1, x2] = [Math.min(a[0], b[0]), Math.max(a[0], b[0])];
  const [y1, y2] = [Math.min(a[1], b[1]), Math.max(a[1], b[1])];
  return x2 > box.l - slack && x1 < box.r + slack && y2 > box.t - slack && y1 < box.b + slack;
}

/** How far two segments run along the same line. */
function overlap([a, b]: Segment, [c, d]: Segment) {
  for (const i of [0, 1] as const) {
    const j = i === 0 ? 1 : 0;
    if (near(a[i], b[i]) && near(c[i], d[i]) && Math.abs(a[i] - c[i]) < 0.03)
      return Math.max(0, Math.min(Math.max(a[j], b[j]), Math.max(c[j], d[j])) - Math.max(Math.min(a[j], b[j]), Math.min(c[j], d[j])));
  }
  return 0;
}
function crosses([a, b]: Segment, [c, d]: Segment) {
  const flat = near(a[1], b[1]);
  if (flat === near(c[1], d[1])) return false;
  const [h, v]: [Segment, Segment] = flat
    ? [
        [a, b],
        [c, d],
      ]
    : [
        [c, d],
        [a, b],
      ];
  const inside = (x: number, p: number, q: number) => x > Math.min(p, q) + EPS && x < Math.max(p, q) - EPS;
  return inside(v[0][0], h[0][0], h[1][0]) && inside(h[0][1], v[0][1], v[1][1]);
}

/** Drops points that don't turn. */
const tidy = (pts: Point[]) => {
  const out = pts.filter((p, i) => !i || !near(p[0], pts[i - 1]![0]) || !near(p[1], pts[i - 1]![1]));
  return out.filter(
    (p, i) =>
      !i || i === out.length - 1 || !((near(out[i - 1]![0], p[0]) && near(p[0], out[i + 1]![0])) || (near(out[i - 1]![1], p[1]) && near(p[1], out[i + 1]![1]))),
  );
};

/** Every sensible path between two boxes: straight, one turn, two turns, three turns. */
function* paths(a: Box, b: Box, cols: number, rows: number) {
  const xs = Array.from({ length: cols + 1 }, (_, i) => Math.min(cols - 0.025, Math.max(0.025, i)));
  const ys = Array.from({ length: rows + 1 }, (_, i) => Math.min(rows - 0.03, Math.max(0.03, i)));
  for (const s of 'rblt')
    for (const e of 'ltrb') {
      const p = SIDES[s]!(a);
      const q = SIDES[e]!(b);
      const [sh, eh] = [s === 'l' || s === 'r', e === 'l' || e === 'r'];
      const mids = [];
      if (sh && eh)
        mids.push(
          ...(near(p[1], q[1]) ? [[]] : []),
          ...xs.map((x) => [
            [x, p[1]],
            [x, q[1]],
          ]),
        );
      else if (!sh && !eh)
        mids.push(
          ...(near(p[0], q[0]) ? [[]] : []),
          ...ys.map((y) => [
            [p[0], y],
            [q[0], y],
          ]),
        );
      else
        mids.push(
          [sh ? [q[0], p[1]] : [p[0], q[1]]],
          ...xs.flatMap((x) =>
            ys.map((y) =>
              sh
                ? [
                    [x, p[1]],
                    [x, y],
                    [q[0], y],
                  ]
                : [
                    [p[0], y],
                    [x, y],
                    [x, q[1]],
                  ],
            ),
          ),
        );
      for (const mid of mids) {
        const pts = tidy([p, ...(mid as Point[]), q]);
        const [n, m] = [pts[1], pts.at(-2)];
        // It has to leave away from its box and arrive from outside the other.
        if (!n || (n[0] - p[0]) * OUT[s]![0] + (n[1] - p[1]) * OUT[s]![1] <= EPS) continue;
        if (!m || (m[0] - q[0]) * OUT[e]![0] + (m[1] - q[1]) * OUT[e]![1] <= EPS) continue;
        yield { pts, end: e };
      }
    }
}

/** Draws every arrow, steps first. Arrows may share a line only when they start or end at the same box. */
export function route(system: Drawing, mode: Mode, phone: boolean) {
  const { at, cols, rows, lanes } = place(system, mode, phone);
  const boxes = Object.fromEntries(Object.entries(at).map(([id, p]) => [id, rect(p, phone ? GAP.phone : GAP.wide)]));
  const wanted = [...system.flow[mode].map(([from, to], i) => ({ from, to, step: i + 1 })), ...system.links[mode].map(([from, to]) => ({ from, to }))];
  const done: Arrow[] = [];
  for (const w of wanted) {
    let best;
    for (const { pts, end } of paths(boxes[w.from]!, boxes[w.to]!, cols, rows)) {
      const segs = segments(pts);
      const blocked = Object.entries(boxes).some(([id, box]) =>
        segs.some((s, i) => ((id === w.from && i === 0) || (id === w.to && i === segs.length - 1) ? false : hits(s, box))),
      );
      if (blocked) continue;
      let cost = length(pts) + 0.45 * (pts.length - 2);
      for (const d of done)
        for (const s of segs)
          for (const t of segments(d.pts)) {
            const along = overlap(s, t);
            const fork = d.from === w.from || d.to === w.to;
            cost += along * (fork ? 0.4 : 30) + (crosses(s, t) ? 1.5 : 0);
          }
      if (!best || cost < best.cost - EPS) best = { ...w, pts, end, cost };
    }
    if (!best) throw new Error(`${system.slug}: no way to draw ${w.from} to ${w.to} (${mode}, ${phone ? 'phone' : 'wide'})`);
    done.push(best);
  }
  // Step numbers sit on the longest stretch that belongs to one arrow only.
  const marks: Point[] = [];
  for (const d of done.filter((x) => x.step)) {
    let best;
    for (const [a, b] of segments(d.pts)) {
      const len = Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]);
      for (const f of [0.5, 0.35, 0.65, 0.2, 0.8]) {
        const p: Point = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
        const crowd = marks.filter((m) => Math.abs(m[0] - p[0]) < 0.16 && Math.abs(m[1] - p[1]) < 0.18).length;
        const shared = done.some(
          (o) =>
            o !== d &&
            segments(o.pts).some(([c, e]) =>
              hits([p, p], { l: Math.min(c[0], e[0]), r: Math.max(c[0], e[0]), t: Math.min(c[1], e[1]), b: Math.max(c[1], e[1]) }, 0.03),
            ),
        );
        const score = Math.min(len, 1) - Math.abs(f - 0.5) * 0.2 - crowd * 5 - (shared ? 2 : 0);
        if (!best || score > best.score) best = { p, score };
      }
    }
    if (!best) throw new Error('Missing step position');
    d.mark = best.p;
    marks.push(best.p);
  }
  return { at, lanes, cols, rows, arrows: done };
}

/** How many times arrows cross. A crossing is allowed, but each one makes the drawing harder to follow. */
export const crossings = (arrows: Arrow[]) =>
  arrows.reduce(
    (n, a, i) => n + arrows.slice(i + 1).reduce((m, b) => m + segments(a.pts).reduce((k, s) => k + segments(b.pts).filter((t) => crosses(s, t)).length, 0), 0),
    0,
  );
export const totalLength = (arrows: Arrow[]) => arrows.reduce((n, a) => n + length(a.pts) + 0.3 * (a.pts.length - 2), 0);

/** Problems a person would see: arrows on top of each other, step numbers that touch, two boxes in one place. */
export function faults(system: Drawing, mode: Mode, phone: boolean, drawn = route(system, mode, phone)) {
  const { at, arrows, cols } = drawn;
  const name = `${system.slug} ${mode} ${phone ? 'phone' : 'wide'}`;
  const out = [];
  const cells = Object.values(at).map(String);
  if (new Set(cells).size !== cells.length) out.push(`${name}: two boxes in one place`);
  if (Object.values(at).some(([c]) => c >= cols)) out.push(`${name}: a box is outside the drawing`);
  arrows.forEach((a, i) => {
    for (const b of arrows.slice(i + 1)) {
      if (a.from === b.from || a.to === b.to) continue;
      const along = Math.max(...segments(a.pts).flatMap((s) => segments(b.pts).map((t) => overlap(s, t))));
      if (along > 0.02) out.push(`${name}: ${a.from} to ${a.to} runs along ${b.from} to ${b.to}`);
    }
  });
  const marks = arrows.filter((a) => a.mark);
  marks.forEach((a, i) =>
    marks
      .slice(i + 1)
      .forEach(
        (b) => Math.abs(a.mark![0] - b.mark![0]) < 0.1 && Math.abs(a.mark![1] - b.mark![1]) < 0.12 && out.push(`${name}: steps ${a.step} and ${b.step} touch`),
      ),
  );
  return out;
}
