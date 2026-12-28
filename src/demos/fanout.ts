import { find, findAll } from '../lib/dom';
import { DOT_ORDER, slowPages } from '../lib/maths/fanout';
import { counter, speaker } from './shared';

export function mount(el: HTMLElement): void {
  const range = find<HTMLInputElement>('input', el);
  const dots = findAll('.dots i', el);
  const say = speaker(find('[role=status]', el));

  const draw = (): string => {
    const calls = Number(range.value);
    const slow = Math.round(slowPages(calls));
    const result = `${slow}% of page loads`;
    range.setAttribute('aria-valuetext', `${calls} ${calls === 1 ? 'call' : 'calls'}`);
    find('label span', el).textContent = String(calls);
    find('.big', el).textContent = result;
    dots.forEach((d, k) => d.classList.toggle('x', DOT_ORDER[k]! < slow));
    return `${result} hit at least one slow call`;
  };
  range.oninput = () => say(draw());
  range.onchange = counter('fanout');
  draw();
}
