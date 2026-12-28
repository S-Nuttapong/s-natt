import { describe, expect, it } from 'vitest';
import { buildSite, clean, postProblem } from '../../src/lib/sync-core.mjs';

const input = (cleared: boolean, review = false) => ({
  review,
  facts: { facts: [{ id: 'fast', cleared, patterns: ['9×'], instead: { big: 'Slow', title: 'first', text: 'General.' } }], links: [{ name: 'A', url: '', note: '', sameAs: true }] },
  stories: { fast: { need: 'People wait.', hard: 'Secret trouble.', idea: 'Secret idea.', changed: 'It got faster. TODO(san): by how much?', detail: 'Secret detail.', unsure: 'Secret doubt.' } },
  full: { fast: { home: { big: '9×', title: 'faster', text: 'Full.' }, case: { title: 'Nine times', what: 'w', result: 'r' } } },
  open: { order: { home: ['fast'], cases: ['fast'] }, fast: { say: 'Slow, first', case: { title: 'Open', what: 'w', result: 'r' } } },
});

describe('what the public build may say', () => {
  it('keeps an uncleared fact to its general wording', () => {
    const s = buildSite(input(false));
    expect(JSON.stringify(s)).not.toMatch(/9×|Secret|Nine|Full/);
    expect(s.stories.fast).toEqual({ need: 'People wait.' });
    expect(s.home[0]).toEqual({ id: 'fast', title: 'Slow, first', text: 'General.' });
    expect(s.cases[0].title).toBe('Open');
  });
  it('uses the full wording once cleared, without notes to San', () => {
    const s = buildSite(input(true));
    expect(s.home[0].big).toBe('9×');
    expect(s.stories.fast.changed).toBe('It got faster.');
    expect(JSON.stringify(s)).not.toMatch(/TODO|draft/);
  });
  it('drops a case whose result is still a note to San', () => {
    const i = input(true);
    i.full.fast.case.result = 'TODO(san): the result.';
    expect(buildSite(i).cases).toEqual([]);
  });
  it('shows and marks everything in the review build', () => {
    const s = buildSite(input(false, true));
    expect(s.home[0]).toMatchObject({ big: '9×', draft: true });
    expect(s.stories.fast.changed).toMatch(/TODO/);
  });
  it('refuses a story id it does not know', () => {
    const i = input(false);
    Object.assign(i.stories, { fastt: { need: 'n', idea: 'Leak.' } });
    expect(() => buildSite(i)).toThrow(/fastt/);
  });
  it('leaves out an uncleared story that no page shows', () => {
    const i = input(false);
    i.open.order = { home: [], cases: [] };
    expect(buildSite(i).stories).toEqual({});
  });
  it('hides profile links with no address', () => expect(buildSite(input(true)).links).toEqual([]));
  it('drops a line that is only a note', () => expect(clean('TODO(san): the result.')).toBeUndefined());
});

describe('approved posts', () => {
  const facts = [{ id: 'fast', cleared: false, patterns: ['9×'] }];
  it('are refused while they mention something uncleared', () => expect(postProblem('We got 9× faster.', facts)).toMatch(/fast/));
  it('are refused while they hold a note to San', () => expect(postProblem('Fine. TODO(san): check.', facts)).toMatch(/TODO/));
  it('go through otherwise', () => expect(postProblem('Fine.', facts)).toBeUndefined());
});
