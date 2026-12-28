/** The page's own script. The model, its library and the replay are loaded only after a button press. */
import { ran } from '../lib/count';
import { find, findAll } from '../lib/dom';
import { costText, forget, MODELS, RUNTIME_MB, stored, type Size } from './models';
import type { Player, Recording, View } from './run';
import { MAX_HAVE, split, tidy, tokens } from './split';

export function mount(root: HTMLElement): void {
  const asked = find<HTMLTextAreaElement>('#asked', root);
  const have = find<HTMLTextAreaElement>('#have', root);
  const list = find('[data-points]', root);
  const aside = find('[data-aside]', root);
  const lines = find('[data-lines]', root);
  const bar = find('[role=progressbar]', root);
  const status = find('[role=status]', root);
  const count = find('[data-count]', root);
  const note = find('[data-note]', root);
  const cost = find('[data-cost]', root);
  const go = find<HTMLButtonElement>('[data-go]', root);
  const cancel = find<HTMLButtonElement>('[data-cancel]', root);
  const watch = find<HTMLButtonElement>('[data-watch]', root);
  const faster = find<HTMLButtonElement>('[data-faster]', root);
  const skip = find<HTMLButtonElement>('[data-skip]', root);
  const remove = find<HTMLButtonElement>('[data-remove]', root);
  const panel = find('[data-panel]', root);
  const sizes = findAll<HTMLInputElement>('input[name=size]', root);

  const phone = matchMedia('(pointer: coarse) and (max-width: 820px)').matches;
  let able = 'gpu' in navigator && !phone;
  const off = new Set<string>();
  /** Goes up whenever a run starts or stops, so an old one can't write over a new one. */
  let turn = 0;
  let busy = false;
  let player: Player | undefined;
  /** Buttons pressed while the recording was still loading. */
  let early = { skip: false, fast: false };
  /** The page follows the point being asked until the visitor scrolls, or skips. */
  let following = false;
  const letGo = (): void => void (following = false);
  for (const type of ['wheel', 'touchmove']) addEventListener(type, letGo, { passive: true });
  addEventListener('keydown', (e) => {
    if (['PageUp', 'PageDown', 'Home', 'End', 'ArrowUp', 'ArrowDown'].includes(e.key) || (e.key === ' ' && !(e.target as Element).closest('button, input, summary, textarea'))) letGo();
  });
  // A press past the page's right edge is on the scrollbar.
  addEventListener('pointerdown', (e) => {
    if (e.clientX >= document.documentElement.clientWidth) letGo();
  });

  const say = (text: string, amount = ''): void => {
    if (status.textContent !== text) status.textContent = text;
    count.textContent = amount;
  };
  const size = (): Size => (sizes.find((s) => s.checked)?.value === 'large' ? 'large' : 'small');

  function draw(request: string): string[] {
    const s = split(request);
    delete list.dataset['recorded'];
    list.replaceChildren(
      ...s.points.map((p) => {
        const li = document.createElement('li');
        const label = document.createElement('label');
        const box = document.createElement('input');
        box.type = 'checkbox';
        box.checked = !off.has(p);
        box.onchange = () => (box.checked ? off.delete(p) : off.add(p));
        label.append(box, p);
        li.append(label);
        return li;
      }),
    );
    const items = s.aside.map((a) => {
      const li = document.createElement('li');
      li.textContent = `${a.text} (${a.kind})`;
      return li;
    });
    find('ul', aside).replaceChildren(...items);
    aside.hidden = !items.length;
    note.textContent = s.over ? `Only the first ${s.points.length} points are used. ${s.over} more are left out.` : s.points.length ? '' : 'Points show up here, one for each line.';
    lines.hidden = bar.hidden = true;
    bar.setAttribute('aria-valuenow', '0');
    find('i', bar).style.width = '0';
    return s.points;
  }

  async function label(): Promise<void> {
    const have = await stored().catch(() => undefined);
    const { mb } = MODELS[size()];
    const state = have?.[size()] ?? 'none';
    if (!busy) go.textContent = state === 'all' ? 'Run' : state === 'some' ? 'Download the rest and run' : `Download ${(mb + RUNTIME_MB).toLocaleString('en')}MB and run`;
    cost.textContent =
      state === 'all'
        ? 'The model is already in this browser, so nothing big is downloaded.'
        : costText(size());
    remove.hidden = !have || (have.small === 'none' && have.large === 'none');
  }

  function setBusy(on: boolean, replaying = false): void {
    busy = on;
    if (on) bar.hidden = false;
    asked.readOnly = have.readOnly = on;
    for (const b of [...sizes, ...findAll<HTMLInputElement>('[data-points] input', root)]) b.disabled = on;
    // Kept focusable, so the keyboard doesn't lose its place.
    for (const b of [go, watch, remove]) on ? b.setAttribute('aria-disabled', 'true') : b.removeAttribute('aria-disabled');
    const inside = [cancel, faster, skip].includes(document.activeElement as HTMLButtonElement);
    cancel.hidden = !on;
    // Focus stays with the results, and the page doesn't move.
    if (!on && inside) panel.focus({ preventScroll: true });
    if (!on) player = undefined;
    faster.hidden = skip.hidden = !(on && replaying);
    cancel.textContent = replaying ? 'Stop' : 'Cancel';
  }

  function bad(box: HTMLTextAreaElement, text: string): void {
    box.setAttribute('aria-invalid', 'true');
    box.focus();
    say(text);
  }

  const view = (items: HTMLElement[], text: string): View => ({ items, have: text, lines, bar, say, following: () => following });

  async function start(): Promise<void> {
    if (busy) return;
    const text = tidy(have.value);
    const points = draw(asked.value).filter((p) => !off.has(p));
    if (!asked.value.trim()) return bad(asked, 'Write what’s being asked for first.');
    if (!text) return bad(have, 'Write what you have first.');
    if (!points.length) return say(list.children.length ? 'Tick at least one point.' : 'There’s no point here for the model to check.');
    const n = tokens(text);
    if (n > MAX_HAVE) return bad(have, `“What you have” is too long for this model. Cut it to about ${(Math.floor((text.length * MAX_HAVE) / n / 100) * 100).toLocaleString('en')} characters.`);
    const mine = ++turn;
    setBusy(true);
    following = true;
    say('Getting ready.');
    try {
      const { bringUp, live, roomFor, tally } = await import('./run');
      bringUp(panel);
      panel.focus({ preventScroll: true });
      const short = (await stored())[size()] === 'all' ? undefined : await roomFor(size());
      if (mine !== turn) return;
      if (short) return void (setBusy(false), (bar.hidden = true), say(short));
      const items = [...list.children].filter((li) => li.querySelector('input')?.checked) as HTMLElement[];
      ran('grind-house');
      const run = await live(size(), points, asked.value, view(items, text));
      if (mine !== turn) return;
      setBusy(false);
      say(`Finished: ${tally(run.points)}. Read each line before you trust it.`);
      root.dispatchEvent(new CustomEvent('grind:done', { detail: run }));
    } catch (e) {
      if (mine !== turn) return;
      const { explain } = await import('./trouble').catch(() => ({ explain: () => 'The page couldn’t load its own files. Check your connection and try again.' }));
      for (const li of findAll('[data-is=asking]', list)) li.removeAttribute('data-is');
      setBusy(false);
      bar.hidden = true;
      say(explain(e));
      if (e instanceof Error && e.message === 'No WebGPU adapter') unable();
    } finally {
      if (able) void label();
    }
  }

  async function play(): Promise<void> {
    if (busy) return;
    const mine = ++turn;
    early = { skip: false, fast: false };
    setBusy(true, true);
    following = true;
    faster.setAttribute('aria-pressed', 'false');
    say('Opening the recording.');
    try {
      const [{ bringUp, markWrong, replay, reveal, tally }, { lesson, wrongLines }, rec] = await Promise.all([import('./run'), import('./wrong'), fetch('/data/grind-run.json').then((r) => (r.ok ? (r.json() as Promise<Recording>) : Promise.reject(new Error('fetch failed'))))]);
      if (mine !== turn) return;
      bringUp(panel);
      off.clear();
      draw(rec.asked);
      list.dataset['recorded'] = '';
      setBusy(true, true);
      // Someone may already have moved to Skip or 4× while it loaded. Leave them there.
      if (![faster, skip].includes(document.activeElement as HTMLButtonElement)) cancel.focus({ preventScroll: true });
      note.textContent = `Recorded on ${rec.date} with the ${rec.model.startsWith(MODELS.small.name) ? 'smaller' : 'bigger'} model. Real answers.${asked.value === rec.asked && have.value === rec.have ? '' : ' It uses the example, not your text.'}`;
      const prefix = (): string => (player?.speed === 4 ? 'Recording, at 4× speed. ' : 'Recording, at real speed. ');
      player = replay(rec, { ...view([...list.children] as HTMLElement[], rec.have), say: (t) => say(prefix() + t) }, (whole) => {
        if (mine !== turn) return;
        setBusy(false);
        for (const li of findAll<HTMLInputElement>('input', list)) li.disabled = true;
        if (!whole) return say('Recording stopped.');
        const items = [...list.children] as HTMLElement[];
        const wrong = wrongLines(rec.points, rec.have);
        markWrong(items, wrong);
        say(`Recording finished: ${tally(rec.points)}. ${lesson(wrong)}`);
        reveal(items.at(-1), { following: () => following }, 12);
      });
      if (early.fast) player.speed = 4;
      if (early.skip) player.skip();
    } catch {
      if (mine !== turn) return;
      setBusy(false);
      bar.hidden = true;
      say('The recording couldn’t be loaded. Check your connection and try again.');
    }
  }

  go.onclick = () => void start();
  watch.onclick = () => void play();
  faster.onclick = () => {
    if (!player) {
      early.fast = !early.fast;
      faster.setAttribute('aria-pressed', String(early.fast));
      return;
    }
    player.speed = player.speed === 1 ? 4 : 1;
    faster.setAttribute('aria-pressed', String(player.speed === 4));
    say((status.textContent ?? '').replace(/at (real|4×) speed/, player.speed === 4 ? 'at 4× speed' : 'at real speed'));
  };
  skip.onclick = () => {
    letGo();
    if (player) player.skip();
    else early.skip = true;
  };
  cancel.onclick = async () => {
    const replaying = Boolean(player);
    turn++;
    player?.stop();
    if (!replaying) {
      (await import('./run')).stop();
      bar.hidden = true;
    }
    for (const li of findAll('[data-is=asking]', list)) li.removeAttribute('data-is');
    setBusy(false);
    if (able) await label();
    say(replaying ? 'Recording stopped.' : remove.hidden ? 'Cancelled. Nothing was kept.' : go.textContent === 'Run' ? 'Cancelled. The model is still in this browser.' : 'Cancelled. The parts that finished downloading are kept. You can delete them.');
  };
  remove.onclick = async () => {
    if (busy) return;
    (await import('./run')).stop();
    await forget();
    await label();
    go.focus();
    say('Deleted. The model is no longer in this browser.');
  };
  for (const box of [asked, have])
    box.oninput = () => {
      box.removeAttribute('aria-invalid');
      draw(asked.value);
      say('');
    };
  for (const s of sizes) s.onchange = () => void label();

  /** Without a graphics card, the recorded run is what's left to offer. */
  function unable(): void {
    able = false;
    findAll('[data-real]', root).forEach((e) => (e.hidden = true));
    watch.classList.remove('o');
    find('[data-why]', root).textContent = phone
      ? 'The model needs about 1.6GB of graphics memory, which is too much for most phones. Watch a recorded run here, or open this page on a computer.'
      : 'This browser can’t reach a graphics card through WebGPU, so the model can’t run here. Watch a recorded run, or open this page in Chrome or Edge on a computer.';
    find('[data-why]', root).hidden = false;
  }

  draw(asked.value);
  if (able) void label();
  else unable();
}
