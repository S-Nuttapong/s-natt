// Decides what the site is allowed to say.
//
//   node scripts/sync.mjs            writes src/data/site.json and src/content/posts/: what San has approved
//   node scripts/sync.mjs --review   writes .private/site.json: everything, with what isn’t approved yet marked
//
// The wording lives in San's private files. Without them (on Netlify, or in anyone's clone)
// this does nothing, and the build uses the committed src/data/site.json.
import { existsSync, mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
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
// The private manifest ties each numbered post and its own drawings to a fact.
// It never grants approval. Missing or unknown dependencies fail closed.
const requirements = Object.entries(read('.private/posts/requirements.json'));
const posts = readdirSync('.private/posts').filter((f) => /^\d.*\.md$/.test(f)).sort().map((file) => {
  const number = Number(file.match(/^\d+/)[0]);
  const text = readFileSync(`.private/posts/${file}`, 'utf8');
  const header = text.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/)?.[1];
  const slug = header?.match(/^slug: +([a-z0-9-]+) *$/m)?.[1];
  if (!slug) throw new Error(`Check the front matter of post ${number}.`);
  const dependencies = requirements.filter(([, group]) => Object.hasOwn(group, number));
  if (number > 5 && dependencies.length === 0) throw new Error(`Missing requirements for post ${number}.`);
  const cleared = dependencies.every(([key]) => facts.facts.some((f) => f.id === key && f.cleared === true));
  const approved = /^reviewed: +true *$/m.test(header) && cleared;
  return { file, text, number, slug, header, dependencies, approved };
});
if (new Set(posts.map((p) => p.number)).size !== posts.length || new Set(posts.map((p) => p.slug)).size !== posts.length)
  throw new Error('Duplicate post number or slug.');

const visible = posts.filter((p) => review || p.approved);
data.postUrls = Object.fromEntries(visible.map((p) => [p.number, `/writing/${p.slug}/`]));
// Only a visible case AND a visible post may contribute a lesson or its evidence.
for (const item of data.cases) {
  if (item.lessons) item.lessons = item.lessons.filter(({ post }) => data.postUrls[post]);
  if (item.chartPost && !data.postUrls[item.chartPost]) {
    delete item.chart;
    delete item.caption;
  }
  delete item.chartPost;
}
data.postMeta = {};
const copies = new Map();
for (const { file, number, slug, header, text, dependencies, approved } of visible) {
  const series = header.match(/^series: +"?([^"\r\n]+)"?$/m)?.[1];
  const tools = header.match(/^tools: +"?([^"\r\n]+)"?$/m)?.[1];
  const figures = {};
  for (const [, name] of text.matchAll(/\{\{fig:([a-z0-9-]+)\}\}/g)) {
    if (!dependencies.some(([, group]) => group[number].includes(name))) throw new Error(`Unexpected figure in post ${number}.`);
    const svg = readFileSync(`.private/update-3/figures/${name}.svg`, 'utf8').trim();
    const caption = svg.match(/^<svg [^>]*data-caption="([^"]+)"/)?.[1];
    if (!caption || /<(?!\/?(?:svg|title|text|rect|circle|line|path)\b)|\s(?:on\w+|[\w:]*href)\s*=|url\s*\(/i.test(svg))
      throw new Error(`Check the drawing in post ${number}.`);
    figures[name] = { svg, caption };
  }
  data.postMeta[slug] = { number, series, tools, figures, ...(!approved && { draft: true }) };
  if (review) continue;

  // Strip unavailable destinations from the Markdown itself, not just the HTML:
  // the generated sources are public too. San's originals are never rewritten.
  const copy = text.replace(/\[([^\]\n]+)\]\((?:https:\/\/s-natt\.dev)?\/writing\/([a-z0-9-]+)\/?\)/g,
    (link, label, target) => visible.some((p) => p.slug === target) ? link : label);
  const content = `${copy}\n${JSON.stringify(figures)}`;
  if (posts.some((p) => !p.approved && content.includes(p.slug))) throw new Error(`Private link in post ${number}.`);
  const problem = postProblem(content, facts.facts);
  if (problem) throw new Error(`Post ${number} is reviewed, but ${problem}.`);
  copies.set(file, copy);
}

if (review) writeFileSync('.private/site.json', JSON.stringify(data, null, 2) + '\n');
else {
  const dir = 'src/content/posts';
  mkdirSync(dir, { recursive: true });
  for (const f of readdirSync(dir)) if (f.endsWith('.md') && !copies.has(f)) unlinkSync(`${dir}/${f}`);
  for (const [file, text] of copies) writeFileSync(`${dir}/${file}`, text);
  writeFileSync('src/data/site.json', JSON.stringify(data, null, 2) + '\n');
  console.log(`sync: ${site.shown.length} cleared facts with their own wording, ${copies.size} publishable posts`);
  const own = (publicId) => Object.keys(publicIds).find((k) => publicIds[k] === publicId) ?? publicId;
  for (const w of waiting) console.log(`sync: ${own(w)} is cleared, but /work/ has nothing to say about it yet. Add a result for it in .private/copy.json.`);
}
