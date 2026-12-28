import { find, findAll, number } from '../lib/dom';
import { chanceText, luckAdvice, luckChance, luckProblem, typicalBest } from '../lib/maths/luck';
import { boxValue, counter, markBox, speaker } from './shared';

/** `wrong` is the box to fix, when there is one. */
export function luckResult(models: number, questions: number, score: number): { big: string; text: string; wrong?: number } {
  const problem = luckProblem(models, questions, score);
  if (problem) return { big: 'No answer yet', text: problem.text, wrong: problem.box };
  const p = luckChance(models, questions, score);
  const best = `${Number(typicalBest(models, questions).toFixed(1))}%`;
  return {
    big: `${chanceText(p)} of the time`,
    text: `That’s how often pure guessing would do at least this well. ${models === 1 ? 'One pure guesser' : `The best of ${number(models)} pure guessers`} typically scores about ${best}. ${luckAdvice(p)} Assumes yes-or-no questions, half of them yes, and models that guess independently.`,
  };
}

export function mount(el: HTMLElement): void {
  const boxes = findAll<HTMLInputElement>('input', el);
  const used = counter('luck-check');
  const say = speaker(find('[role=status]', el));

  const draw = (): string => {
    const [models, questions, score] = boxes.map(boxValue) as [number, number, number];
    const r = luckResult(models, questions, score);
    find('[data-big]', el).textContent = r.big;
    find('[data-text]', el).textContent = r.text;
    markBox(boxes, r.wrong);
    return `${r.big}. ${r.text}`;
  };
  for (const b of boxes) {
    b.oninput = () => say(draw());
    b.onchange = used;
  }
  draw();
}
