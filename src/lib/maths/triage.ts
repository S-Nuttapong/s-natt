import { rng } from '../random';

const NAMES = ['tidy-parse', 'route-kit', 'mini-crypt', 'yamlette', 'fetchling', 'date-loom', 'queue-bee', 'img-press', 'authlet', 'logpile', 'csv-hopper', 'cache-moth'];

export const LANES = [
  { id: 'bump', title: 'Bump the version', when: 'A safe release exists' },
  { id: 'pin', title: 'Pin a nested package', when: 'The parent hasn’t updated' },
  { id: 'ai', title: 'Agent edits code', when: 'The new version breaks calls' },
  { id: 'hu', title: 'Ask a person', when: 'No fixed release yet' },
] as const;
export type Lane = (typeof LANES)[number]['id'];

/** What the rules can see about an invented package. */
export interface Package {
  name: string;
  /** A release without the hole exists. */
  fixed: boolean;
  /** Another package brings it in, and that one still asks for the old version. */
  nested: boolean;
  /** The fixed release changed something the code calls. */
  breaks: boolean;
}

/** The rules, in the order they run. The first one that matches decides. */
export const RULES: readonly { lane: Lane; test: (p: Package) => boolean; why: string }[] = [
  { lane: 'hu', test: (p) => !p.fixed, why: 'There’s no fixed release yet, so a person decides what to do.' },
  { lane: 'pin', test: (p) => p.nested, why: 'Another package brings it in and hasn’t updated, so the safe version is pinned.' },
  { lane: 'ai', test: (p) => p.breaks, why: 'The fixed release changed something the code calls, so the agent edits those calls.' },
  { lane: 'bump', test: () => true, why: 'A fixed release exists and nothing else changes, so the version number goes up.' },
];

export const route = (p: Package): { lane: Lane; rule: number; why: string } => {
  const i = RULES.findIndex((r) => r.test(p));
  return { lane: RULES[i]!.lane, rule: i + 1, why: RULES[i]!.why };
};

export const FIRST_BATCH = 64;

/** The next batch that has something for the agent to do. About one in seven has nothing. */
export function nextSeed(seed: number): number {
  do seed += 57;
  while (!batch(seed).some((p) => route(p).lane === 'ai'));
  return seed;
}

export const FIXED_SHARE = 0.9;
export const BREAKS_FROM = 0.72;

/** Nine invented packages. About half need only a version bump. */
export function batch(seed: number): Package[] {
  const u = rng(seed);
  return NAMES.map((name) => ({ name, at: u() }))
    .sort((a, b) => a.at - b.at)
    .slice(0, 9)
    .map(({ name }) => {
      const x = u();
      return { name, fixed: x < FIXED_SHARE, nested: x >= 0.5 && x < BREAKS_FROM, breaks: x >= BREAKS_FROM && x < FIXED_SHARE };
    });
}
