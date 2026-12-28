import { escapeHtml, find, number } from '../lib/dom';
import { findLeaks, type LeakReport, MAX_ROWS } from '../lib/maths/rows';
import { counter } from './shared';

export const TRAIN = 'farm,rain_mm,temp,yield\nA12,812,27.4,3.1\nA13,640,28.9,2.2\nB07,905,26.8,3.6\nB08,711,28.1,2.7\nC21,560,29.5,1.9';
export const TEST = 'farm,rain_mm,temp,yield\nB07,905,26.8,3.6\nC22,698,28.0,2.6\nA13,640,28.9,2.3\nD02,830,27.1,3.2';
const SHOWN = 100;
const LONG = 240;

export function summaryHtml(r: LeakReport): string {
  const found = r.exact + r.near;
  const notes: string[] = [];
  if (r.header) notes.push('I read the first line as column names.');
  if (r.skippedTrain + r.skippedTest)
    notes.push(
      `Only the first ${number(MAX_ROWS)} rows of each box were checked. Left out: ${[r.skippedTrain && `${number(r.skippedTrain)} training`, r.skippedTest && `${number(r.skippedTest)} test`].filter(Boolean).join(' and ')}.`,
    );
  if (found > SHOWN) notes.push(`The list shows the first ${SHOWN} of ${number(found)}.`);
  const note = notes.length ? `<p class="cap">${notes.join(' ')}</p>` : '';
  if (!r.train || !r.test) {
    const empty = !r.train && !r.test ? 'either box' : r.train ? 'the test box' : 'the training box';
    return `<p class="sp">There are no rows in ${empty}${r.header ? ', only column names' : ''}. Paste some, then try again.</p>`;
  }
  const verdict = !found
    ? 'No copies found. Leaks through time or a disguised column can still hide.'
    : !r.exact
      ? 'Near copies can be real leaks, or just rows that look alike. Check the list.'
      : found / r.test > 0.05
        ? 'Your score is probably too good.'
        : 'That can make your score look a little better than it is.';
  return `<p class="big sp">${number(found)} of ${number(r.test)} test ${r.test === 1 ? 'row' : 'rows'}</p><p>${number(r.exact)} exact and ${number(r.near)} near ${r.near === 1 ? 'copy' : 'copies'} of training rows. ${verdict}</p>${note}`;
}

export function listHtml(r: LeakReport): string {
  if (!r.matches.length || !r.train) return '';
  const rows = r.matches.slice(0, SHOWN).map((m) => {
    const text = escapeHtml(m.text.length > LONG ? `${m.text.slice(0, LONG)}…` : m.text);
    return m.kind === 'copy'
      ? `<li><b>Copy</b>. Test line ${m.testLine} is training line ${m.trainLine}: ${text}</li>`
      : `<li><b>Near copy</b>. Test line ${m.testLine} differs from training line ${m.trainLine} in one value: ${text}</li>`;
  });
  return `<div class="out" role="region" aria-label="Rows found in both" tabindex="0"><ul>${rows.join('')}</ul></div>`;
}

export function mount(el: HTMLElement): void {
  const train = find<HTMLTextAreaElement>('#leak-train', el);
  const test = find<HTMLTextAreaElement>('#leak-test', el);
  const used = counter('leak-finder');
  find('button', el).onclick = () => {
    const report = findLeaks(train.value, test.value);
    find('[data-sum]', el).innerHTML = summaryHtml(report);
    find('[data-list]', el).innerHTML = listHtml(report);
    if (report.train && report.test) used();
  };
}
