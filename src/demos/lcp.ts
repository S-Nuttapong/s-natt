import { find, findAll, number } from '../lib/dom';
import { lcp, seconds } from '../lib/maths/lcp';
import { counter, speaker } from './shared';

export function mount(el: HTMLElement): void {
  const ranges = findAll<HTMLInputElement>('input', el);
  const values = findAll('label span', el);
  const bars = findAll('.part i', el);
  const used = counter('lcp');
  const say = speaker(find('[role=status]', el));

  const draw = (): string => {
    const ms = ranges.map((r) => Number(r.value));
    const { total, worst, advice } = lcp(ms);
    find('.big', el).textContent = seconds(total);
    find('[data-advice]', el).textContent = advice;
    ms.forEach((v, k) => {
      values[k]!.textContent = `${number(v)} ms`;
      ranges[k]!.setAttribute('aria-valuetext', `${number(v)} milliseconds`);
      bars[k]!.style.flex = String(v);
      bars[k]!.classList.toggle('x', k === worst);
    });
    return `${seconds(total)}. ${advice}`;
  };
  for (const r of ranges) {
    r.oninput = () => say(draw());
    r.onchange = used;
  }
  draw();
}
