// Decides what the site is allowed to say.
//
//   node scripts/sync.mjs            writes src/data/site.json and src/content/posts/: what San has approved
//   node scripts/sync.mjs --review   writes .private/site.json: everything, with what isn’t approved yet marked
//
// The wording lives in San's private files. Without them (on Netlify, or in anyone's clone)
// this does nothing, and the build uses the committed src/data/site.json.
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { buildSite, postProblem } from '../src/lib/sync-core.mjs';

const review = process.argv.includes('--review');
const read = (f) => JSON.parse(readFileSync(f, 'utf8'));

if (!existsSync('.private/facts.json')) {
  if (review) throw new Error('The review build needs the .private folder.');
  console.log('sync: no private folder here, using the committed content');
  process.exit(0);
}

// The public files use neutral names.
const { publicIds, about: _, ...copy } = read('.private/copy.json');
const id = (k) => publicIds[k] ?? k;
const rename = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [id(k), v]));
const facts = read('.private/facts.json');

const site = buildSite({
  review,
  facts: { ...facts, facts: facts.facts.map((f) => ({ ...f, id: id(f.id) })) },
  stories: rename(read('.private/stories.json')),
  full: rename(copy),
  open: read('.private/open-copy.json'),
});
const { waiting, ...data } = site;
const text = (f) => readFileSync(`.private/posts/${f}`, 'utf8');

if (review) writeFileSync('.private/site.json', JSON.stringify(data, null, 2) + '\n');
else {
  const reviewed = readdirSync('.private/posts').filter((f) => /^\d.*\.md$/.test(f) && /^reviewed:\s*true\s*$/m.test(text(f)));
  // Checked before anything is written, so a stopped sync changes nothing.
  for (const f of reviewed) {
    const problem = postProblem(text(f), facts.facts);
    if (problem) throw new Error(`${f} is reviewed, but ${problem}.`);
  }
  const dir = 'src/content/posts';
  mkdirSync(dir, { recursive: true });
  for (const f of readdirSync(dir)) if (f.endsWith('.md') && !reviewed.includes(f)) unlinkSync(`${dir}/${f}`);
  for (const f of reviewed) copyFileSync(`.private/posts/${f}`, `${dir}/${f}`);
  writeFileSync('src/data/site.json', JSON.stringify(data, null, 2) + '\n');
  console.log(`sync: ${site.shown.length} cleared facts with their own wording, ${reviewed.length} reviewed posts`);
  const own = (publicId) => Object.keys(publicIds).find((k) => publicIds[k] === publicId) ?? publicId;
  for (const w of waiting) console.log(`sync: ${own(w)} is cleared, but /work/ has nothing to say about it yet. Add a result for it in .private/copy.json.`);
}
