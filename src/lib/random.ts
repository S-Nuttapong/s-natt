/** Small seeded random generator, so a demo shows the same thing on every visit. */
export const rng = (seed: number) => (): number => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

/** A normally distributed number from a uniform generator. */
export const normal = (u: () => number): number => Math.sqrt(-2 * Math.log(u() + 1e-9)) * Math.cos(6.283185 * u());
