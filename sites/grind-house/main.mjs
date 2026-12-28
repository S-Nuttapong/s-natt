import run from './run.json';
import { asText, evidence, parseJobs, ranked, verdict } from './board.mjs';
import { load } from './live.mjs';
import { costText, forget } from '../../src/grind/models.ts';
import { watchRuns } from '../lit-algo/public/count.mjs';

watchRuns('grind-house');

const el = id => document.getElementById(id);
const node = (tag, text) => {
  const element = document.createElement(tag);
  element.textContent = text;
  return element;
};
const status = text => { el('status').textContent = text; };
let session;
let controller;
let timer;
let pendingDrop = 0;

function checksFor(checks) {
  return checks.map(check => {
    const item = node('article', '');
    item.append(node('strong', check.point), node('span', verdict(check.result)), node('p', evidence(check, session.profile)));
    return item;
  });
}

function draw() {
  const { jobs, results, index, profile, recorded } = session;
  const job = jobs[index];
  const ranking = ranked(jobs, results);
  const checks = results[index] ?? [];
  el('mode').textContent = recorded ? 'Recorded run · fictional jobs and profile' : 'Local run · your inputs';
  el('person').textContent = profile === run.profile ? 'Mira’s profile · fictional' : 'Profile for this run';
  el('profile').textContent = profile;
  el('count').textContent = jobs.length - index - 1;
  while (el('pile').childElementCount > jobs.length - index - 1) el('pile').firstElementChild.remove();
  if (!el('pile').childElementCount) el('pile').textContent = 'No more jobs waiting.';
  el('current').replaceChildren(node('h3', job.title), ...checksFor(checks));
  if (checks.length < job.points.length) el('current').append(node('p', `Checking: ${job.points[checks.length]}`));
  el('copy').disabled = !ranking.length;
  // Keep previously opened results and keyboard focus as new entries arrive.
  for (const [position, entry] of ranking.entries()) {
    const id = `job-${entry.index}`;
    if (el(id)) continue;
    const li = node('li', '');
    li.id = id;
    const detail = node('details', '');
    const title = node('summary', entry.title);
    title.prepend(node('span', `${entry.passes}/${entry.checks.length}`));
    detail.append(title, ...checksFor(entry.checks));
    li.append(detail);
    el('ranking').insertBefore(li, el('ranking').children[position] ?? null);
  }
  status(`${ranking.length} of ${jobs.length} jobs checked.${recorded ? ' Condensed replay. No model download.' : ''}`);
}

function halt() {
  clearTimeout(timer);
  controller?.abort();
  controller = null;
}

function finish() {
  halt();
  if (!session.recorded) window.dispatchEvent(new Event('grind-house:run'));
  el('toggle').hidden = true;
  status('Finished. Open a ranked job to check the evidence.');
}

function replay() {
  const { index } = session;
  session.results.push(run.results[index]);
  draw();
  if (index === run.jobs.length - 1) return finish();
  timer = setTimeout(() => { session.index++; replay(); }, 2700);
}

async function grind() {
  const { signal } = controller;
  const { size, profile, jobs, results } = session;
  status('Preparing Qwen…');
  try {
    const engine = await load(size, p => {
      if (!signal.aborted) status(p.stage === 'download' ? `Downloading · ${Math.floor(p.mb)} MB` : `Loading · ${Math.round(p.part * 100)}%`);
    }, signal);
    while (session.index < jobs.length) {
      const index = session.index;
      const checks = results[index] ??= [];
      const job = jobs[index];
      while (checks.length < job.points.length) {
        draw();
        const check = await engine.check(job.points[checks.length], profile);
        signal.throwIfAborted();
        checks.push(check);
      }
      draw();
      session.index++;
    }
    finish();
  } catch (error) {
    if (signal.aborted) return;
    halt();
    el('toggle').textContent = 'Resume';
    if (error.message.startsWith('Incomplete model download.')) return status(error.message);
    status(/WebGPU/.test(error.message) ? 'WebGPU is unavailable. Watch the recording instead.' :
      'Qwen stopped. Try Resume. If the download is damaged, clear everything and start again.');
  }
}

function begin(jobs, profile, recorded) {
  halt();
  session = { jobs, profile, recorded, index: 0, results: [], size: el('size').value };
  controller = new AbortController();
  el('pile').replaceChildren(...jobs.slice(1).map(next => {
    const details = node('details', '');
    details.append(node('summary', next.title), ...next.points.map(point => node('p', point)));
    return details;
  }));
  el('copied').textContent = '';
  el('ranking').replaceChildren();
  el('toggle').hidden = false;
  el('toggle').textContent = 'Stop';
  if (!recorded) {
    draw();
    return grind();
  }
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    session.results = run.results;
    session.index = jobs.length - 1;
    draw();
    finish();
  } else replay();
}

el('toggle').onclick = () => {
  if (controller) {
    halt();
    el('toggle').textContent = 'Resume';
    status('Stopped. Resume from here.');
  } else {
    controller = new AbortController();
    el('toggle').textContent = 'Stop';
    if (session.recorded) {
      session.index++;
      replay();
    } else grind();
  }
};

function example() {
  pendingDrop++;
  el('bio').value = run.profile;
  el('posts').value = run.jobs.map(job => [job.title, ...job.points].join('\n')).join('\n\n');
}
function settings(open) {
  el('settings').hidden = !open;
  el('edit').setAttribute('aria-expanded', String(open));
}
el('example').onclick = example;
el('size').onchange = () => { el('cost').textContent = costText(el('size').value); };
el('edit').onclick = () => {
  if (session?.recorded && controller) el('toggle').click();
  settings(el('settings').hidden);
};
el('posts').oninput = () => { pendingDrop++; };
el('posts').ondragover = event => event.preventDefault();
el('posts').ondrop = async event => {
  event.preventDefault();
  const token = ++pendingDrop;
  const files = [...event.dataTransfer.files];
  if (files.some(file => !/\.txt$/i.test(file.name)) || files.reduce((n, f) => n + f.size, 0) > 100000) {
    return status('Drop plain .txt files up to 100 KB total.');
  }
  try {
    const text = files.length ? (await Promise.all(files.map(file => file.text()))).join('\n\n') : event.dataTransfer.getData('text/plain');
    if (token === pendingDrop && text) el('posts').value = text;
  } catch { if (token === pendingDrop) status('Could not read that file. Paste the text instead.'); }
};
el('start').onclick = () => {
  const profile = el('bio').value.trim();
  if (!profile) return status('Enter a profile first.');
  try {
    const jobs = parseJobs(el('posts').value);
    settings(false);
    begin(jobs, profile, false);
    el('toggle').focus();
  } catch (error) { status(error.message); }
};
el('watch').onclick = () => {
  settings(false);
  begin(run.jobs, run.profile, true);
};
el('copy').onclick = async () => {
  const source = session;
  const text = asText(ranked(session.jobs, session.results), session.profile);
  try {
    await navigator.clipboard.writeText(text);
    if (session === source) el('copied').textContent = 'Copied.';
  } catch {
    if (session !== source) return;
    const field = node('textarea', text);
    field.setAttribute('aria-label', 'Select and copy results');
    el('copied').replaceChildren(field);
    field.select();
  }
};
el('clear').onclick = async () => {
  halt();
  session = null;
  pendingDrop++;
  for (const id of ['bio', 'posts']) el(id).value = '';
  for (const id of ['mode', 'person', 'profile', 'current', 'pile', 'ranking', 'count', 'copied']) el(id).replaceChildren();
  el('toggle').hidden = true;
  el('copy').disabled = true;
  settings(true);
  status('Clearing…');
  try {
    if ('caches' in window) await forget();
    status('Inputs, results and cached models cleared.');
  } catch { status('Inputs and results cleared. Remove cached models in your browser settings.'); }
};

el('app').hidden = false;
example();
el('size').onchange();
el('watch').click();
