import { calm, find, findAll } from '../lib/dom';
import { startStory } from './story';

startStory(find('#story'));

// Skip without adding #results to the address, so coming back later returns to the same place.
find('a[href="#results"]').addEventListener('click', (e) => {
  if (e.ctrlKey || e.metaKey || e.shiftKey) return;
  e.preventDefault();
  const results = find('#results');
  results.scrollIntoView();
  results.focus({ preventScroll: true });
});

// Problem picker: every answer is already in the page, so this only chooses one.
const buttons = findAll<HTMLButtonElement>('#problems button');
const answers = findAll('#answers > div');
buttons.forEach((button, chosen) =>
  button.addEventListener('click', () => {
    buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(i === chosen)));
    answers.forEach((a, i) => {
      a.classList.toggle('on', i === chosen);
      a.querySelector('ol')?.classList.toggle('in-up', i === chosen);
    });
  }),
);

/** Counts up to the number in an element once. The finished text is what the page came with. */
function countUp(el: HTMLElement): void {
  const text = el.textContent;
  const found = /[\d.]+/.exec(text)?.[0];
  if (!found) return;
  const decimals = found.split('.')[1]?.length ?? 0;
  const start = performance.now();
  const tick = (now: number): void => {
    const t = Math.min(1, Math.max(0, (now - start) / 900));
    el.textContent = t < 1 ? text.replace(found, (Number(found) * (1 - (1 - t) ** 3)).toFixed(decimals)) : text;
    if (t < 1) requestAnimationFrame(tick);
  };
  tick(start);
}
if (!calm()) {
  const seen = new IntersectionObserver((entries) => {
    for (const { isIntersecting, target } of entries) {
      if (!isIntersecting) continue;
      seen.unobserve(target);
      countUp(target as HTMLElement);
    }
  });
  findAll('[data-count]').forEach((el) => seen.observe(el));
}
