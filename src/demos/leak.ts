import { find, findAll } from '../lib/dom';
import { type Cell, gridPath, leakTest, tally } from '../lib/maths/leak';
import { counter, speaker } from './shared';

/** Picked to show the true averages: 50% with nothing leaked, and 80% with 60% leaked, as over many runs. */
export const SEED = 120;
export const SHARE = 60;

export const leakText = (n: Record<Cell, number>): string =>
  `Orange squares were leaked (${n.leaked}), other filled squares were lucky guesses (${n.lucky}), and outlined ones were wrong (${n.wrong}).`;

export function mount(el: HTMLElement): void {
  const range = find<HTMLInputElement>('input', el);
  const paths = findAll<SVGPathElement>('path', el);
  const used = counter('leak');
  const say = speaker(find('[role=status]', el));
  let seed = SEED;

  const draw = (): string => {
    const { cells, score } = leakTest(seed, Number(range.value));
    (['leaked', 'lucky', 'wrong'] as const).forEach((kind, i) => paths[i]?.setAttribute('d', gridPath(cells, kind)));
    const text = leakText(tally(cells));
    const result = `${Math.round(score)}% correct`;
    range.setAttribute('aria-valuetext', `${range.value}% of the test`);
    find('label span', el).textContent = `${range.value}%`;
    find('.big', el).textContent = result;
    find('[data-text]', el).textContent = text;
    find('svg', el).setAttribute('aria-label', `Grid of 200 test questions. ${text}`);
    return result;
  };
  range.oninput = () => say(draw());
  range.onchange = used;
  find('button', el).onclick = () => {
    seed += 91;
    say(`New data. ${draw()}`);
    used();
  };
  draw();
}
