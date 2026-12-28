import { find, findAll, number } from '../lib/dom';
import { aeoProblem, answersNeeded, noiseGap, percentText } from '../lib/maths/aeo';
import { boxValue, counter, markBox, speaker } from './shared';

const short = (n: number): string => String(Number(n.toFixed(2)));

/** Rates in percent. `wrong` is the box to fix, when there is one. */
export function aeoSize(now: number, hoped: number, answers: number): { big: string; text: string; wrong?: number } {
  const problem = aeoProblem(now, hoped, answers);
  if (problem) return { big: 'No answer yet', text: problem.text, wrong: problem.box };
  const gap = hoped - now;
  const need = answersNeeded(now / 100, hoped / 100);
  const noise = percentText(noiseGap(answers, now / 100, gap / 100));
  const points = `${short(gap)} ${short(gap) === '1' ? 'point' : 'points'}`;
  return {
    big: `${number(need)} each time`,
    text:
      `Check that many answers before a change and that many after, and you’d catch a real rise from ${short(now)}% to ${short(hoped)}% four times in five. ` +
      `With ${number(answers)} each time, a gap of ${points} or more shows up ${noise.replace(/^[UO]/, (c) => c.toLowerCase())} of the time even if you stay at ${short(now)}%. ` +
      (answers >= need ? 'You have enough.' : `You need ${number(need - answers)} more each time.`),
  };
}

export function mount(el: HTMLElement): void {
  const boxes = findAll<HTMLInputElement>('input', el);
  const used = counter('aeo');
  const say = speaker(find('[role=status]', el));

  const draw = (): string => {
    const [now, hoped, answers] = boxes.map(boxValue) as [number, number, number];
    const r = aeoSize(now, hoped, answers);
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
