import test from 'node:test';
import assert from 'node:assert/strict';
import { accuracy, asText, parseJobs, ranked } from './board.mjs';
import { jobs, key, profile } from './sample.mjs';
import first from './recording.json' with { type: 'json' };
import second from './decision.json' with { type: 'json' };
import run from './run.json' with { type: 'json' };
import { checkQuote } from '../../src/grind/quote.ts';

test('each run covers the same jobs and every accepted quote exists', () => {
  for (const record of [first, second, run]) {
    assert.deepEqual(record.jobs, jobs);
    assert.equal(record.profile, profile);
    assert.deepEqual(record.results.map(row => row.map(r => r.point)), jobs.map(job => job.points));
    for (const check of record.results.flat()) {
      if (['met', 'partly'].includes(check.result)) {
        assert.ok(checkQuote(check.tries.at(-1).quote, profile, check.point).ok);
      }
    }
  }
});

test('accuracy includes every labelled requirement, even failed checks', () => {
  assert.deepEqual(key.map(row => row.length), jobs.map(job => job.points.length));
  assert.deepEqual(accuracy(key, run.results), [
    {label:'met', right:9, total:16},
    {label:'partly', right:2, total:6},
    {label:'missing', right:10, total:14},
    {label:'all', right:21, total:36},
  ]);
  assert.throws(() => accuracy(key, []));
});

test('only complete jobs rank; sort by fraction, break ties by input order', () => {
  const entries = parseJobs('A\r\nX\r\nY\r\n\r\nB\nX\n\nC\nY\n\nD\nX\nY');
  const pass = {result:'met'};
  const checks = [[pass,{result:'partly'}], [pass], [pass], [pass]];
  assert.deepEqual(ranked(entries, checks).map(job => job.title), ['B','C','A']);
  assert.equal(ranked(entries, checks).at(-1).fit, 0.5);
  assert.throws(() => parseJobs('Title only'));
  assert.throws(() => parseJobs('Title\n' + 'x\n'.repeat(61)));
});

test('copy includes evidence, missing answers and ranking', () => {
  const text = asText(ranked(jobs,run.results),profile);
  assert.match(text,/^1\. Parts buyer \(3\/3 passed\)/);
  assert.match(text,/Fail · missing/);
  assert.ok(text.includes(profile.split('\n')[0]));
});
