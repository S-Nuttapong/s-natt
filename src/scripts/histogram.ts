import { find, findAll } from '../lib/dom';

// The page is built with the chart and every percentile worked out. This only moves the line.
const root = find('[data-tail]');
const values: number[] = JSON.parse(root.dataset['tail'] ?? '[]');
const end = Number(root.dataset['end']);
const slider = find<HTMLInputElement>('#pc', root);
const readout = find('#pv', root);
const bars = findAll('#hist i', root);

const show = () => {
  const p = Number(slider.value);
  const v = values[(p - 50) * 2] ?? 0;
  readout.textContent = `P${p}: ${v.toFixed(1)} s`;
  slider.setAttribute('aria-valuetext', `P${p}: ${v.toFixed(1)} seconds`);
  bars.forEach((b, i) => b.classList.toggle('x', ((i + 1) / bars.length) * end > v));
};
slider.addEventListener('input', show);
show();
