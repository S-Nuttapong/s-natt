import { calm, find, findAll } from '../lib/dom';

// Two pages load side by side, in real time. The times come from the page.
const status = find('#race-status');
const lanes = findAll('[data-lane]').map((el) => ({
  name: el.dataset['lane'] ?? '',
  seconds: Number(el.dataset['seconds']),
  screen: find('.sc', el),
  clock: find('.big', el),
}));
const last = Math.max(...lanes.map((l) => l.seconds));
let frame = 0;

find('#load').addEventListener('click', () => {
  cancelAnimationFrame(frame);
  const start = performance.now();
  // With reduced motion the wait is the same, but no digits run.
  const still = calm();
  const waiting = new Set(lanes);
  for (const l of lanes) {
    l.screen.classList.remove('on');
    l.clock.textContent = still ? 'Loading' : '0.0 s';
  }
  status.textContent = 'Loading both pages.';

  const tick = (now: number) => {
    const elapsed = Math.max(0, (now - start) / 1000);
    for (const l of waiting) {
      if (elapsed < l.seconds) {
        if (!still) l.clock.textContent = `${elapsed.toFixed(1)} s`;
        continue;
      }
      waiting.delete(l);
      l.screen.classList.add('on');
      l.clock.textContent = `${l.seconds.toFixed(1)} s`;
      status.textContent = waiting.size ? `${l.name} has loaded.` : 'Both have loaded.';
    }
    if (elapsed < last) frame = requestAnimationFrame(tick);
  };
  frame = requestAnimationFrame(tick);
});
