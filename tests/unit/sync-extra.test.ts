import { describe, expect, it } from 'vitest';
import { buildSite } from '../../src/lib/sync-core.mjs';
const site = (cleared: unknown) =>
  buildSite({
    review: false,
    facts: { facts: [{ id: 'fast', cleared, patterns: ['9×'], instead: { big: 'Slow', title: 'first', text: 'General.' } }], links: [{ name: 'A', url: 'https://a.test', note: 'My page. San: check this', sameAs: true }] },
    stories: { fast: { need: 'People wait.', idea: 'Secret idea.' } },
    full: { fast: { home: { big: '9×', title: 'faster', text: 'Full.' }, case: { title: 'Nine times', what: 'w', result: 'r' } } },
    open: { order: { home: ['fast'], cases: ['fast'] }, fast: { say: 'Slow, first', case: { title: 'Open', what: 'w', result: 'r' } } },
  });
describe('extra', () => {
  it.each([undefined, null, 'false', 'yes', 1])('treats cleared: %s as not cleared', (v) => {
    const s = site(v);
    expect(JSON.stringify(s)).not.toMatch(/9×|Secret|Nine|Full/);
    expect(s.shown).toEqual([]);
    expect(s.waiting).toEqual([]);
  });
  it('leaves notes to San out of the links', () => expect(site(false).links[0].note).toBe('My page'));
});
