import { expect, test } from 'vitest';
import type { Part } from '../../src/lib/systems/types';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { crossings, faults, route } from '../../src/lib/systems/layout';
import { SYSTEMS } from '../../src/lib/systems';
import { limits, loadAt, need, usage, verdict } from '../../src/lib/systems/state';
import { readWords } from '../../src/lib/maths/thai';
import { CODE } from '../../src/lib/systems/code';

test('diagrams use the real dictionary and only recommend growth beyond the first limit', () => {
  expect(CODE.thaiWords).toBe(readWords(readFileSync('public/data/thai-words.txt', 'utf8')).length);
  expect(new Set(SYSTEMS.map(s => s.slug)).size).toBe(6);
  for (const system of SYSTEMS) {
    const first = limits(system.parts)[0]!;
    expect(first.at).toBeGreaterThan(0);
    expect(verdict(system.parts, 'later', Math.floor(first.at)).big).toBe('I wouldn’t build this yet');
    expect(verdict(system.parts, 'later', Math.floor(first.at) + 1).big).not.toBe('I wouldn’t build this yet');
  }
});

test('all systems match their sources and have readable paths', () => {
  const repo = process.cwd();
  const bad: string[] = [];
  const want = (ok: unknown, text: string) => ok || bad.push(text);
  const words = (t: string) => t.split(/\s+/).length;
  const BANNED: [RegExp, string][] = [
    [/[—–]/, 'a long dash'],
    [/\b(leverage|seamless|robust|scalable|cutting-edge|passionate|expert|world-class|elegant|powerful)\b/i, 'a boast or a buzzword'],
    [/\b(kubernetes|kafka|microservices?|web-?scale)\b/i, 'a tool name that explains nothing'],
  ];
  // The release vocabulary itself must stay out of public source. Read every
  // expression from the supplied checker as data, without executing its code.
  const source = join(repo, '.private/update-4/reference/check-systems.mjs');
  if (existsSync(join(repo, '.private/settings.json'))) {
    const rules = readFileSync(source, 'utf8').split('const BANNED = [')[1]!.split('];')[0]!;
    const entries = [...rules.matchAll(/\[\/(.+)\/([a-z]*), '([^']+)'\]/g)];
    expect(entries.length).toBe(5);
    for (const [, pattern, flags, reason] of entries) BANNED.push([new RegExp(pattern!, flags), reason!]);
  }

  for (const s of SYSTEMS) {
    const here = (p: Part) => `${s.slug} / ${p.id ?? p}`;
    for (const mode of ['now', 'later'] as const)
      for (const phone of [false, true]) {
        bad.push(...faults(s, mode, phone));
        const x = crossings(route(s, mode, phone).arrows);
        want(x === 0, `${s.slug} ${mode} ${phone ? 'phone' : 'wide'}: arrows cross ${x} times. Move a box, or run arrange.mjs`);
      }
    const ids = s.parts.map((p) => p.id);
    want(new Set(ids).size === ids.length, `${s.slug}: two parts share an id`);
    for (const p of s.parts) {
      const live = p.in !== 'later';
      want(!live || p.files?.length || p.outside, `${here(p)}: a live box must name its code`);
      want(live || !p.files, `${here(p)}: a plan can't name code`);
      want(live || p.when, `${here(p)}: a plan must say when it would be built`);
      want(!live || p.stops, `${here(p)}: a live box must say what happens if it stops`);
      want(!p.instead || s.parts.some((q) => q.id === p.instead && q.in === 'now'), `${here(p)}: replaces something that isn't live`);
      want(p.title.length <= 24 && p.sub.length <= 30, `${here(p)}: title or line too long for its box`);
      if (repo && live) for (const f of p.files ?? []) want(existsSync(join(repo, f)), `${here(p)}: ${f} doesn't exist. Has the code moved?`);
      for (const t of [p.title, p.sub, p.does, p.why, p.stops, p.when, p.outside].filter((v): v is string => Boolean(v))) {
        for (const [re, name] of BANNED) want(!re.test(t), `${here(p)}: ${name} in "${t}"`);
        for (const one of t.split(/(?<=[.!?”])\s+/)) want(words(one) <= 30, `${here(p)}: a sentence of ${words(one)} words`);
        want(!/undefined|NaN|\bnull\b|\$\{/.test(t), `${here(p)}: broken text "${t}"`);
      }
      for (const slider of [s.load.min, s.load.start, s.load.max]) {
        if (p.limit) want(Number.isFinite(usage(p.limit, loadAt(slider)).part), `${here(p)}: its limit isn't a number`);
        if (p.need) want(!/NaN|undefined/.test(need(p.need, loadAt(slider))), `${here(p)}: its need isn't a number`);
      }
    }
    const all = limits(s.parts);
    want(all.length > 0, `${s.slug}: nothing has a limit, so the slider does nothing`);
    want(
      all.every((p) => loadAt(s.load.start) <= p.at),
      `${s.slug}: something is already full when the page opens`,
    );
    want(
      all.some((p) => loadAt(s.load.max) > p.at),
      `${s.slug}: nothing ever fills up, so there's no reason for a plan`,
    );
    want(s.choices.length === 3, `${s.slug}: needs three choices`);
    want(
      s.sums.every(([, , from, file]) => from && (!file || !repo || existsSync(join(repo, file)))),
      `${s.slug}: a number doesn't say where it's from`,
    );
  }
  expect(bad).toEqual([]);
});
