import type { Meter, Mode } from '../lib/systems/types';
/** Makes one drawing interactive. Everything it needs is already in the page. */
import { loadAt, need, say, usage, verdict } from '../lib/systems/state';

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export function mount(root: HTMLElement) {
  const one = <T extends HTMLElement = HTMLElement>(q: string) => root.querySelector<T>(q)!;
  const all = (q: string) => [...root.querySelectorAll<HTMLElement>(q)];
  const parts: Meter[] = JSON.parse(one('.data').textContent!);
  const slider = one<HTMLInputElement>('input[type=range]');
  const walk = one('.walk'),
    about = one('.about'),
    words = one('.words');
  const caption = one('.caption'),
    dot = one('.dot'),
    play = one('.play');
  const mode = () => one<HTMLInputElement>('.switch input:checked').value as Mode;
  const phone = () => getComputedStyle(one('.board')).getPropertyValue('--phone').trim() === '1';
  /** On narrow screens the words about a box cover the bottom of the screen. */
  const covers = () => getComputedStyle(about).position === 'fixed';
  const layer = () => one(`.layer[data-mode=${mode()}][data-on=${phone() ? 'phone' : 'wide'}]`);
  const list = () => one(`.steps-list[data-mode=${mode()}]`);
  let step = 0;
  let timer = 0;
  let moving: Animation | undefined;
  let picked: HTMLElement | undefined;

  const size = () => {
    const load = loadAt(Number(slider.value));
    one('output').textContent = say(load);
    slider.setAttribute('aria-valuetext', say(load));
    for (const p of parts) {
      const box = (q: string) => one(`.box[data-id=${p.id}] ${q}`);
      if (p.limit) {
        const u = usage(p.limit, load);
        box('.meter').classList.toggle('full', u.full);
        one(`.box[data-id=${p.id}]`).classList.toggle('full', u.full);
        box('.meter i').style.width = `${Math.min(100, Math.max(1, u.part * 100))}%`;
        box('.meter span').textContent = u.text;
      }
      if (p.need) box('.need').textContent = need(p.need, load);
    }
    const v = verdict(parts, mode(), load);
    one('.verdict strong').textContent = `${v.big}.`;
    one('.verdict span').textContent = v.text;
  };

  const pause = () => {
    clearTimeout(timer);
    timer = 0;
    play.textContent = step && step < list().children.length ? 'Carry on' : 'Play';
  };
  /** Shows a step. With `move`, a dot travels along its arrow first. */
  const show = (n: number, move = false) => {
    step = n;
    moving?.cancel();
    dot.hidden = true;
    for (const e of all('[data-step]')) e.classList.toggle('on', Number(e.dataset.step) === n);
    for (const b of all('.steps-list button')) Number(b.dataset.step) === n ? b.setAttribute('aria-current', 'step') : b.removeAttribute('aria-current');
    caption.hidden = !n;
    if (!n) return 0;
    caption.textContent = `${n}. ${list().children[n - 1]!.querySelector('span')!.textContent}`;
    if (!move || calm()) return 0;
    const [, , cols, rows] = layer().querySelector('svg')!.getAttribute('viewBox')!.split(' ').map(Number);
    const pts = layer()
      .querySelector(`polyline[data-step="${n}"]`)!
      .getAttribute('points')!
      .split(' ')
      .map((p) => p.split(',').map(Number) as [number, number]);
    const far = pts.map((p, i) => (i ? Math.hypot((p[0] - pts[i - 1]![0]) * 1.4, p[1] - pts[i - 1]![1]) : 0));
    const total = far.reduce((a, b) => a + b, 0);
    let run = 0;
    const ms = Math.min(1500, 500 + total * 350);
    dot.hidden = false;
    moving = dot.animate(
      pts.map(([x, y], i) => ({ left: `${(x / cols!) * 100}%`, top: `${(y / rows!) * 100}%`, offset: Math.min(1, (run += far[i]!) / total) })),
      { duration: ms, easing: 'ease-in-out', fill: 'forwards' },
    );
    moving.onfinish = () => (dot.hidden = true);
    return ms;
  };
  const go = () => {
    const last = list().children.length;
    if (step >= last) return pause();
    const ms = show(step + 1, true);
    timer = window.setTimeout(go, ms + 900 + caption.textContent!.length * 28);
  };
  const close = () => {
    if (!picked) return;
    picked.setAttribute('aria-pressed', 'false');
    about.hidden = true;
    walk.hidden = false;
    picked = undefined;
  };
  const pick = (box: HTMLElement) => {
    if (box === picked) return close();
    close();
    pause();
    show(0);
    play.textContent = 'Play';
    picked = box;
    box.setAttribute('aria-pressed', 'true');
    words.innerHTML = one(`[data-about="${box.dataset.id}"]`).innerHTML;
    about.scrollTop = 0;
    about.hidden = false;
    walk.hidden = true;
    if (covers()) {
      const over = box.getBoundingClientRect().bottom + 16 - about.getBoundingClientRect().top;
      if (over > 0) scrollBy({ top: over, behavior: calm() ? 'auto' : 'smooth' });
    }
  };

  slider.oninput = size;
  for (const r of all('.switch input'))
    r.onchange = () => {
      close();
      show(0);
      pause();
      size();
      try {
        history.replaceState(null, '', mode() === 'later' ? '#plan' : location.pathname + location.search);
      } catch {
        // A page inside another page may not change the address. The drawing still works.
      }
    };
  for (const b of all('.box')) b.onclick = () => pick(b);
  for (const b of all('.steps-list button')) b.onclick = () => (pause(), show(Number(b.dataset.step), true), pause());
  play.onclick = () => {
    if (timer) return pause();
    if (step >= list().children.length) show(0);
    play.textContent = 'Pause';
    if (covers()) one('.board').scrollIntoView({ block: 'start', behavior: calm() ? 'auto' : 'smooth' });
    go();
  };
  one('.next').onclick = () => (pause(), show(Math.min(step + 1, list().children.length), true), pause());
  one('.back').onclick = () => (pause(), show(Math.max(step - 1, 0), true), pause());
  one('.close').onclick = () => {
    const box = picked;
    close();
    box?.focus({ preventScroll: true });
  };
  root.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !picked) return;
    const box = picked;
    close();
    box.focus({ preventScroll: true });
  });
  if (location.hash === '#plan') one<HTMLInputElement>('.switch input[value=later]').checked = true;
  root.classList.add('js');
  size();
}
