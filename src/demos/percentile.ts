import { find, findAll, number } from '../lib/dom';
import { type Servers, servers } from '../lib/maths/percentile';
import { counter, speaker } from './shared';

export const REQUESTS = 500;
export const TYPICAL = 900;
const ms = (n: number): string => `${number(Math.round(n))} ms`;

export const percentileText = (r: Servers): string =>
  `The three P95s are ${r.each.map((v) => number(Math.round(v))).join(', ').replace(/, ([\d,]+)$/, ' and $1')} ms. The real P99 is ${ms(r.p99)}. Two healthy servers handle 9,000 requests each. All of it is simulated.`;

export function mount(el: HTMLElement): void {
  const [requests, typical] = findAll<HTMLInputElement>('input', el) as [HTMLInputElement, HTMLInputElement];
  const [average, real] = findAll('.big', el);
  const [a, b] = findAll('label span', el);
  const run = servers();
  const used = counter('percentile');
  const say = speaker(find('[role=status]', el));

  const draw = (): string => {
    const n = Number(requests.value);
    const t = Number(typical.value);
    const r = run(n, t);
    average!.textContent = ms(r.average);
    real!.textContent = ms(r.p95);
    a!.textContent = number(n);
    b!.textContent = ms(t);
    requests.setAttribute('aria-valuetext', `${number(n)} requests`);
    typical.setAttribute('aria-valuetext', `${number(t)} milliseconds`);
    find('[data-text]', el).textContent = percentileText(r);
    return `Average of the three P95s: ${ms(r.average)}. Real P95: ${ms(r.p95)}`;
  };
  for (const r of [requests, typical]) {
    r.oninput = () => say(draw());
    r.onchange = used;
  }
  draw();
}
