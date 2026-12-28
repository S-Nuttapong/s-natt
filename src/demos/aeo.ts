import { find, number } from '../lib/dom';
import { answersNeeded, noiseGap, percentText, SIZES } from '../lib/maths/aeo';
import { counter, speaker } from './shared';

export const aeoAdvice = (n: number): string =>
  n >= answersNeeded(0.2, 0.25)
    ? 'Enough to catch a real rise from 20% to 25% about four times in five.'
    : 'Too few to trust a small change. To catch a rise from 20% to 25%, you need about 1,100 each time.';

export function mount(el: HTMLElement): void {
  const range = find<HTMLInputElement>('input', el);
  const say = speaker(find('[role=status]', el));

  const draw = (): string => {
    const n = SIZES[Number(range.value)] ?? SIZES[1];
    const chance = percentText(noiseGap(n, 0.2, 0.05));
    range.setAttribute('aria-valuetext', `${number(n)} answers each time`);
    find('label span', el).textContent = number(n);
    find('.big', el).textContent = chance;
    find('[data-text]', el).textContent = aeoAdvice(n);
    return `${chance} chance of a gap of 5 points or more when nothing changed`;
  };
  range.oninput = () => say(draw());
  range.onchange = counter('aeo');
  draw();
}
