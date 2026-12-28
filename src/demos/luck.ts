import { find, number } from '../lib/dom';
import { guessers, TRIES } from '../lib/maths/luck';
import { counter, speaker } from './shared';

export function mount(el: HTMLElement): void {
  const range = find<HTMLInputElement>('input', el);
  const say = speaker(find('[role=status]', el));
  const scores = guessers();

  const draw = (): string => {
    const tries = TRIES[Number(range.value)] ?? 1;
    const best = `${Math.max(...scores.slice(0, tries))}%`;
    range.setAttribute('aria-valuetext', `${number(tries)} ${tries === 1 ? 'model' : 'models'}`);
    find('label span', el).textContent = number(tries);
    find('.big', el).textContent = best;
    return `Best score by guessing: ${best}`;
  };
  range.oninput = () => say(draw());
  range.onchange = counter('luck');
  draw();
}
