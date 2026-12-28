import { escapeHtml, find, findAll, number } from '../lib/dom';
import { allowed, BUSINESS, readWords, suggest, thaiProblem, tidy } from '../lib/maths/thai';
import { counter, speaker } from './shared';

const edits = (n: number): string => (n === 0 ? 'exact' : n === 1 ? '1 edit' : `${n} edits`);

/** The suggestions as list items, and as one sentence for screen readers, with each Thai word marked as Thai. Both are escaped. */
export function answer(typed: string, words: readonly string[]): { html: string; say: string } {
  const query = tidy(typed);
  const found = suggest(query, words);
  const problem = thaiProblem(query) ?? (found.length ? undefined : `No match within ${allowed(query) === 1 ? 'one edit' : 'two edits'}`);
  if (problem) return { html: `<li lang="en" style="grid-template-columns:1fr">${problem}</li>`, say: problem };
  return {
    html: found.map((s) => `<li><span>${escapeHtml(s.word)}</span><i style="width:${100 - s.edits * 30}%"></i><span lang="en" style="font-size:16px">${edits(s.edits)}</span></li>`).join(''),
    say: found.map((s) => `<span lang="th">${escapeHtml(s.word)}</span>, ${edits(s.edits)}`).join('. '),
  };
}

export function mount(el: HTMLElement): void {
  const input = find<HTMLInputElement>('input', el);
  const list = find('.cand', el);
  const note = find('[data-list]', el);
  const used = counter('thai');
  const say = speaker(find('[role=status]', el), 'innerHTML');
  let words: readonly string[] = BUSINESS;
  let loading = false;

  const draw = (): void => {
    const a = answer(input.value, words);
    list.innerHTML = a.html;
    say(a.say);
    if (words === BUSINESS) note.textContent = `Using ${BUSINESS.length} business words while the full list loads.`;
  };
  const load = async (): Promise<void> => {
    if (loading) return;
    loading = true;
    try {
      const r = await fetch('/data/thai-words.txt');
      if (!r.ok) throw new Error(String(r.status));
      words = readWords(await r.text());
      draw();
      note.textContent = `Looked through ${number(words.length)} words.`;
    } catch {
      loading = false;
      draw();
      note.textContent = `The full list didn’t load, so this is using ${BUSINESS.length} business words.`;
    }
  };
  input.onfocus = load;
  input.oninput = () => {
    void load();
    draw();
    used();
  };
  for (const b of findAll('button', el))
    b.onclick = () => {
      input.value = b.textContent ?? '';
      void load();
      draw();
      used();
    };
  // A browser can bring back what was typed before a reload.
  if (input.value !== input.defaultValue) {
    draw();
    void load();
  }
}
