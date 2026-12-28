/** Every tool whose runs are counted. The server drops any other name. */
export const TOOLS = ['leak', 'leak-finder', 'luck', 'luck-check', 'thai', 'aeo', 'sorter', 'lit-algo', 'grind-house', 'lcp', 'bundle', 'percentile', 'fanout'] as const;
export type ToolId = (typeof TOOLS)[number];
export type Runs = Partial<Record<ToolId, number>>;

export const TOOL_NAMES: Record<ToolId, string> = {
  leak: 'Leak demo',
  'leak-finder': 'Leak finder',
  luck: 'Luck demo',
  'luck-check': 'Luck check',
  thai: 'Thai typo fixer',
  aeo: 'AEO sample size',
  sorter: 'Work sorter',
  'lit-algo': 'lit-algo',
  'grind-house': 'grind-house',
  lcp: 'Load time parts',
  bundle: 'Import cost',
  percentile: 'Percentiles',
  fanout: 'Slow calls',
};
