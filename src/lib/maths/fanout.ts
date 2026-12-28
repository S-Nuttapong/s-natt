/** Percent of page loads that meet at least one slow call, when each call is slow `rate` of the time. */
export const slowPages = (calls: number, rate = 0.01): number => 100 * (1 - (1 - rate) ** calls);

/** Spreads the coloured dots over the grid instead of filling it from the top. */
export const DOT_ORDER: number[] = Array.from({ length: 100 }, (_, k) => (k * 37) % 100);
