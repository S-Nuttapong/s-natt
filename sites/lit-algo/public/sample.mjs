export const rng = (a) => () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  },
  nor = (u) =>
    Math.sqrt(-2 * Math.log(Math.max(Number.MIN_VALUE, u()))) *
    Math.cos(6.283185 * u());
/* chance that at least one of N guessers gets k or more of n right */
const luck = (n, k, N) => {
  let l = -n * Math.LN2,
    t = 0;
  for (let i = 0; i <= n; i++) {
    if (i >= k) t += Math.exp(l);
    l += Math.log((n - i) / (i + 1));
  }
  t = Math.min(1, t);
  return t >= 1 ? 1 : -Math.expm1(N * Math.log1p(-t));
};
/* people: 4 measurements and a yes or no. effect = how far apart the yes group really is */
const make = (u, n, e, flip) =>
  Array.from({ length: n }, () => {
    const y = u() < 0.5 ? 1 : 0,
      x = [0, 1, 2, 3].map(
        (j) => nor(u) + (j < 2 ? (y ? e : -e) * (flip ? -0.15 : 1) : 0),
      );
    return { x, y };
  });
const near = (tr, p) => {
  let b = 1e9,
    y = 0;
  for (const q of tr) {
    let d = 0;
    for (let j = 0; j < 4; j++) d += (q.x[j] - p.x[j]) ** 2;
    if (d < b) {
      b = d;
      y = q.y;
    }
  }
  return y;
};
const mid = (tr) => {
  const m = [
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ],
    c = [0, 0];
  tr.forEach((p) => {
    c[p.y]++;
    p.x.forEach((v, j) => (m[p.y][j] += v));
  });
  m.forEach((r, y) => r.forEach((v, j) => (r[j] = v / (c[y] || 1))));
  return (p) => {
    const d = m.map((r) => r.reduce((s, v, j) => s + (v - p.x[j]) ** 2, 0));
    return d[1] < d[0] ? 1 : 0;
  };
};
const hits = (te, f) => te.map((p) => f(p) === p.y);
const sum = (a) => a.reduce((s, v) => s + (v ? 1 : 0), 0),
  pc = (k, n) => Math.round((100 * k) / n);
const S = [
  {
    t: "Seed colour predicts sprouting",
    c: "“Our model knows which seeds will sprout.”",
    n: 200,
    leak: 0.6,
    e: 0,
    N: 1,
    near: 1,
  },
  {
    t: "Birdsong predicts tomorrow’s rain",
    c: "“After careful tuning, our best model beats chance.”",
    n: 100,
    leak: 0,
    e: 0,
    N: 400,
  },
  {
    t: "An evening walk predicts good sleep",
    c: "“People who walk in the evening sleep better, and we can tell who.”",
    n: 200,
    leak: 0,
    e: 0.42,
    N: 3,
  },
  {
    t: "Humming helps you find your keys",
    c: "“Early results are very encouraging.”",
    n: 20,
    leak: 0,
    e: 0.12,
    N: 4,
    small: 1,
  },
  {
    t: "Handwriting reveals your age group",
    c: "“Works in every classroom we tested.” They tested one school.",
    n: 200,
    leak: 0,
    e: 0.75,
    N: 5,
    flip: 1,
  },
  {
    t: "Tea leaves predict exam grades",
    c: "“We can tell who will pass.”",
    n: 200,
    leak: 0.5,
    e: 0.0,
    N: 20,
    near: 1,
  },
];

export { luck, make, near, mid, hits, sum, pc, S };
