/**
 * What this site may use in a month on Netlify's older free plan, and what one visit costs.
 * At 100% of traffic, calls or form messages, Netlify pauses every site on the account.
 * https://docs.netlify.com/manage/billing/billing-for-legacy-plans/legacy-pricing-plans/
 */
export const PLAN = { trafficGB: 100, edgeCalls: 1_000_000, functionCalls: 125_000, messages: 100 };

/** Milliseconds: three page loads in four show their main content within this. The page promises it. */
export const PROMISE = 2500;

/** The nightly total gets six tries, in netlify/functions/total.mts. */
export const TOTAL_CALLS = 180;

/**
 * The heaviest three-page visit, leaving out the 2023 slides, before a tool is used, with nothing saved from last time.
 * Measured with `node scripts/visit/measure.mjs <address of a build>`. Run it again when pages change a lot.
 */
export const VISIT = { pages: 3, calls: 3, KB: 110 };

// Cold files, including the model worker but not externally hosted weights.
// Sum each build's individually gzipped files, rounded up to the next KB.
export const TOOL_KB = { studies: 134, jobs: 2364 };
export function combinedBudget(visits: number): string {
  const calls = visits * (VISIT.calls + 2);
  const traffic = visits * (VISIT.KB + TOOL_KB.studies + TOOL_KB.jobs) / 1e6;
  return `If each visitor also runs the older study checker and grind-house once, that’s ${calls.toLocaleString('en')} of ${PLAN.edgeCalls.toLocaleString('en')} calls and about ${traffic.toLocaleString('en', { maximumFractionDigits: 1 })} of ${PLAN.trafficGB} GB across all three sites.`;
}

/** The small AI model on the grind-house page, and the GitHub file it needs. */
export const MODEL_MB = 454;
/** A guess, and the page says so. */
export const VISITS_PER_MESSAGE = 1000;

const rough = (n: number): number => Number(n.toPrecision(2));
const say = (n: number): string => (n >= 1e6 && n % 1e5 === 0 ? `${n / 1e6} million` : n.toLocaleString('en'));

export const LIMIT_AT = {
  messages: PLAN.messages * VISITS_PER_MESSAGE,
  calls: PLAN.edgeCalls / VISIT.calls,
  traffic: (PLAN.trafficGB * 1e6) / VISIT.KB,
};

export interface Stage {
  /** Visits a month. */
  at: number;
  title: string;
  text: string;
}

/** What gives way as visits grow, in the order it happens. */
export const STAGES: Stage[] = [
  {
    at: 0,
    title: 'Start with static files',
    text: `The tools run on the visitor’s device, so each new person adds almost no work. The AI model comes from a public host. From mine, ${say(Math.floor((PLAN.trafficGB * 1000) / MODEL_MB))} downloads would use up the month’s traffic.`,
  },
  ...[
    {
      at: LIMIT_AT.messages,
      title: `At ${say(rough(LIMIT_AT.messages))}, the contact form fills up`,
      text: `If one visitor in ${say(VISITS_PER_MESSAGE)} writes to me, that’s the ${PLAN.messages} messages a month I can receive. Before then, I’d store messages somewhere else.`,
    },
    {
      at: LIMIT_AT.calls,
      title: `At about ${say(rough(LIMIT_AT.calls))}, the counter hits its limit`,
      text: `${['No', 'One', 'Two', 'Three', 'Four', 'Five'][VISIT.calls] ?? VISIT.calls} counting calls a visit add up to the ${say(PLAN.edgeCalls)} I’m allowed. Before then, I’d count one visit in ten and multiply.`,
    },
    {
      at: LIMIT_AT.traffic,
      title: `At about ${say(rough(LIMIT_AT.traffic))}, the traffic runs out`,
      text: `${VISIT.KB}KB a visit adds up to the ${PLAN.trafficGB}GB I’m allowed. Before then, I’d pay for a bigger plan.`,
    },
  ].sort((a, b) => a.at - b.at),
];

export const visitsAt = (slider: number): number => Number((10 ** slider).toPrecision(1));

/** The numbers beside the slider, in words. */
export function growth(visits: number): { visits: string; rate: string; use: string; due: string } {
  const perSecond = (visits * VISIT.calls) / 2_592_000;
  /** Part of a monthly limit: "30% of" or, past it, "3 times". */
  const part = (at: number): string => {
    const p = (100 * visits) / at;
    return p < 1 ? 'under 1% of' : p <= 100 ? `${Math.round(p)}% of` : `${say(Number((p / 100).toPrecision(2)))} times`;
  };
  const due = STAGES.filter((s) => visits >= s.at).length;
  return {
    visits: visits.toLocaleString('en'),
    rate: `${perSecond < 0.1 ? 'Under 0.1' : perSecond < 10 ? perSecond.toFixed(1) : say(Math.round(perSecond))} a second`,
    use: `That’s ${part(LIMIT_AT.calls)} the calls and ${part(LIMIT_AT.traffic)} the traffic I get for free.`,
    due: `${due} of ${STAGES.length} steps due.`,
  };
}
