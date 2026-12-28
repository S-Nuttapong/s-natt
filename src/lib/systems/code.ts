import { PLAN, VISIT, TOOL_KB, VISITS_PER_MESSAGE } from '../counting/budget';
import { MODELS, RUNTIME_MB } from '../../grind/models';
import { answersNeeded } from '../maths/aeo';
import { BREAKS_FROM, FIXED_SHARE } from '../maths/triage';
import { limit } from '../../../sites/lit-algo/public/rows.mjs';
import run from '../../../sites/grind-house/run.json';
import measured from './measured.json';
export { GUESS } from './guesses';

const requirements = run.results.flat();
const elapsed = requirements.flatMap((row) => row.tries).reduce((sum, attempt) => sum + attempt.ms, 0);
export const CODE = {
  plan: PLAN,
  visit: VISIT,
  toolKB: TOOL_KB,
  visitsPerMessage: VISITS_PER_MESSAGE,
  smallMB: MODELS.small.mb,
  runtimeMB: RUNTIME_MB,
  boardSecondsPerPoint: elapsed / 1000 / requirements.length,
  maxBytes: limit,
  thaiWords: measured.thaiWords,
  thaiNsPerWord: measured.thaiNsPerWord,
  answersEach: answersNeeded(0.2, 0.25),
  toAgent: FIXED_SHARE - BREAKS_FROM,
  toPerson: 1 - FIXED_SHARE,
};
export const MONTH = 30 * 24 * 3600;
export const n = (x: number) => x.toLocaleString('en');
export const PLAIN = 'This step runs in your browser. If it fails, you can’t rely on the result.';
