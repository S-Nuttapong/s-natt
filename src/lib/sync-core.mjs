// The rules for what each build may say. Pure functions, so they can be tested.

/** Stories about public work, with nothing to clear. */
const ALWAYS_OPEN = ['thai', 'aeo', 'sorter', 'live', 'grind-house'];

const TODO = /\s*TODO\(san\)[^.?!]*[.?!]?/g;

/** Removes notes to San. Returns undefined when nothing is left. */
export const clean = (text) => {
  const t = text.replace(TODO, '').trim();
  return t || undefined;
};

/** The same for every string inside an object. */
const deepClean = (v) =>
  typeof v === 'string'
    ? (clean(v) ?? '')
    : Array.isArray(v)
      ? v.map(deepClean).filter((x) => x !== '')
      : v && typeof v === 'object'
        ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, deepClean(x)]).filter(([, x]) => x !== ''))
        : v;

/** Why an approved post can't be published yet, or undefined when it can. */
export function postProblem(text, facts) {
  const hit = facts.find((f) => f.cleared !== true && f.patterns.some((p) => new RegExp(p, 'i').test(text)));
  if (hit) return `it mentions “${hit.id}”, which isn't cleared in facts.json`;
  if (text.includes('TODO(san)')) return 'it still has a TODO(san) note';
  return undefined;
}

/** @param {{review: boolean, facts: any, stories: any, full: any, open: any}} input */
export function buildSite({ review, facts, stories, full, open }) {
  const byId = new Map(facts.facts.map((f) => [f.id, f]));
  // A story is either about a fact, or on this list. A mistyped id stops the build instead of leaking.
  const cleared = (id) => {
    if (byId.has(id)) return byId.get(id).cleared === true;
    if (ALWAYS_OPEN.includes(id)) return true;
    throw new Error(`“${id}” is not a fact, and not on the list of stories anyone may read.`);
  };
  const shows = (id) => review || cleared(id);
  const draft = (id) => (review && !cleared(id) ? { draft: true } : {});

  /** Story text. An uncleared story keeps only `need`, which is general knowledge. */
  const story = (id) => {
    const s = stories[id];
    if (!s) return undefined;
    if (!shows(id)) return { need: s.need };
    if (review) return { ...s };
    return Object.fromEntries(Object.entries(s).map(([k, v]) => [k, clean(v)]).filter(([, v]) => v));
  };

  /** Picks the full wording for facts that may be shown, and the open wording for the rest. */
  const pick = (id, part) => {
    const words = (shows(id) ? full[id]?.[part] : undefined) ?? open[id]?.[part];
    return review || !words ? words : deepClean(words);
  };

  const home = open.order.home.map((id) => {
    const said = byId.get(id).instead;
    const words = shows(id) ? full[id].home : { title: open[id]?.say ?? `${said.big} ${said.title}`, text: said.text };
    return { id, ...words, ...draft(id) };
  });

  const cases = open.order.cases
    .map((id) => {
      const c = pick(id, 'case');
      return c?.result && { id, ...c, ...draft(id) }; // no result San may share yet, so no case
    })
    .filter(Boolean)
    // What a visitor can open comes first.
    .sort((a, b) => Number(Boolean(b.href)) - Number(Boolean(a.href)));

  const parts = (part) =>
    Object.fromEntries(
      Object.keys({ ...full, ...open })
        .filter((id) => !['order', 'about', 'employers', 'firsts'].includes(id))
        .map((id) => [id, pick(id, part)])
        .filter(([, v]) => v !== undefined)
        .map(([id, v]) => [id, { ...v, ...draft(id) }]),
    );

  return {
    review,
    /** Facts San has cleared that still can't be shown, for the message after a sync. */
    waiting: review ? [] : facts.facts.filter((f) => f.cleared && f.patterns.length && !cases.some((c) => c.id === f.id)).map((f) => f.id),
    shown: facts.facts.filter((f) => shows(f.id) && full[f.id]).map((f) => f.id),
    home,
    firsts: open.firsts ?? [],
    employers: home.some((h) => h.big) ? full.employers : open.employers,
    cases,
    scenes: parts('scene'),
    method: parts('method'),
    research: parts('research'),
    question: parts('question'),
    opening: Object.values(parts('opening'))[0],
    pages: parts('page'),
    // An uncleared story that no page shows is left out altogether.
    stories: Object.fromEntries(
      Object.keys(stories)
        .filter((id) => shows(id) || home.some((h) => h.id === id) || cases.some((c) => c.id === id))
        .map((id) => [id, story(id)]),
    ),
    links: facts.links.filter((l) => l.url).map(({ name, url, sameAs, note }) => ({ name, url, sameAs, note: note.split(/\.? San:/)[0] })),
  };
}
