import { speaker } from '../demos/shared';
import { PROMISE, combinedBudget, growth, visitsAt } from '../lib/counting/budget.ts';
import { SMALL, type Stats } from '../lib/counting/stats.ts';
import { TOOL_NAMES, type ToolId } from '../lib/counting/tools.ts';
import { find, findAll, number } from '../lib/dom';

const date = (day: string, year = true): string => new Date(day).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', ...(year && { year: 'numeric' }), timeZone: 'UTC' });
const put = (id: string, text: string): void => void (find(`#${id}`).textContent = text);
/** Null means slower than the last bucket, undefined means there isn't enough to say. */
const time = (ms: number | null | undefined): string => (ms === undefined ? 'Not yet' : ms === null ? 'Over 30 s' : `${(ms / 1000).toFixed(ms % 100 ? 2 : 1)} s`);

const month = (m: string): string => new Date(`${m}-01`).toLocaleDateString('en-GB', { month: 'long', timeZone: 'UTC' });
const say = speaker(find('#say'));

/** Writes a line with one part in bold, and that part in the ink colour. */
function strong(id: string, before: string, bold: string, after = ''): void {
  const b = document.createElement('b');
  b.textContent = bold;
  find(`#${id}`).replaceChildren(before, b, after);
}

/** There are no numbers to show, for now or because they didn’t load. */
function none(title: string, text: string): void {
  put('title', title);
  put('cap', text);
  find('#day').setAttribute('aria-hidden', 'true');
  find('#frame').dataset['state'] = 'none';
  say(`${title}. ${text}`);
}

function show(s: Stats): void {
  if (!s.since) return none('Nothing counted yet', 'Counting starts with the first visit after this site goes live. I add the numbers up once a day, so the first ones appear the day after.');
  if (!s.days.length || !s.through) return none(`Counting since ${date(s.since)}`, 'I add the numbers up once a day, just after midnight UTC. The first full day appears here after that.');

  const thisMonth = new Date().toISOString().slice(0, 7);
  put('runs', number(s.month?.runs ?? 0));
  const when = s.month && s.month.month !== thisMonth ? `in ${month(s.month.month)}` : 'this month';
  put('runs-label', `tool runs ${when}`);
  put('p75', time(s.load?.p75));
  put('p99', time(s.load?.p99));
  if (s.load?.p75 === null) put('p75-note', 'More than one page load in four took longer to show its main content.');
  if (s.load?.p99 === null) put('p99-note', 'More than 1 in 100 took longer than this.');
  put('loads', number(s.load?.loads ?? 0));

  const top = Math.max(...s.days.map((d) => d.runs));
  const best = s.days.find((d) => d.runs === top);
  const bars = findAll('#day i');
  s.days.forEach((d, i) => {
    const bar = bars[i];
    if (!bar) return;
    bar.className = d.waiting || (!d.loads && !d.runs) ? 'none' : d.loads < SMALL ? 'few' : '';
    bar.style.height = `${top ? (100 * d.runs) / top : 0}%`;
  });
  const busiest = top && best ? `The busiest day was ${date(best.day, false)}, with ${number(top)} ${top === 1 ? 'run' : 'runs'}.` : 'No tool runs in these 30 days.';
  find('#day').setAttribute('aria-label', `Tool runs per day for 30 days, up to ${date(s.through)}. ${busiest} The table below has every day.`);
  put('from', date(s.days[0]?.day ?? s.through, false));
  put('to', date(s.through, false));
  const loads = s.load?.loads ?? 0;
  const enough = loads >= SMALL;
  const kept = (s.load?.p75 ?? Infinity) <= PROMISE;
  strong('verdict', `I promised ${PROMISE / 1000} s. `, enough ? `So far, ${kept ? 'kept' : 'broken'}.` : 'Too early to say.');
  const late = s.days.filter((d) => d.waiting).length;
  const notes = [
    `Tool runs per day, last 30 days. The latest day is orange. ${busiest} Counting since ${date(s.since)}.`,
    late && `${late === 1 ? 'One day is' : `${late} days are`} still being added up and not in these numbers.`,
    s.days.some((d) => d.loads && d.loads < SMALL) && `An outlined day had fewer than ${SMALL} page loads, which is a small sample.`,
  ];
  strong(
    'cap',
    '',
    enough ? `So far I’m ${kept ? 'keeping' : 'breaking'} my promise.` : `Only ${number(loads)} page ${loads === 1 ? 'load' : 'loads'} so far, so it’s too early to say if I’m keeping my promise.`,
    ` ${notes.filter(Boolean).join(' ')}`,
  );

  const tools = Object.entries(s.month?.tools ?? {}).sort((a, b) => b[1] - a[1]);
  put('tools', tools.length ? `By tool, ${when}: ${tools.map(([t, n]) => `${TOOL_NAMES[t as ToolId]} ${number(n)}`).join(', ')}.` : `No tool runs ${when}.`);
  const since = s.since;
  find('#rows').replaceChildren(
    ...s.days
      .filter((d) => d.day >= since)
      .reverse()
      .map((d) => {
        const row = document.createElement('tr');
        for (const text of [date(d.day, false), ...(d.waiting ? ['Not added up yet', '', ''] : [number(d.runs), number(d.loads), d.loads ? time(d.p75) + (d.loads < SMALL ? ', small sample' : '') : 'No page loads'])]) row.insertCell().textContent = text;
        return row;
      }),
  );
  find('#frame').dataset['state'] = 'ready';
  say('The numbers have loaded.');
}

fetch('/api/stats', { signal: AbortSignal.timeout(10_000) })
  .then((r) => (r.ok ? (r.json() as Promise<Stats>) : Promise.reject(new Error(String(r.status)))))
  .then(show)
  .catch(() => none('The numbers didn’t load', 'Reload the page to try again.'));

const slider = find<HTMLInputElement>('#vs');
slider.addEventListener('input', () => {
  const visits = visitsAt(Number(slider.value));
  const g = growth(visits);
  put('combined', combinedBudget(visits));
  slider.setAttribute('aria-valuetext', g.visits);
  put('vn', g.visits);
  put('ve', g.rate);
  put('use', g.use);
  put('due', g.due);
  say(`${g.rate}. ${g.use} ${g.due}`);
  for (const li of findAll('#vk li')) li.classList.toggle('on', visits >= Number(li.dataset['at']));
});
