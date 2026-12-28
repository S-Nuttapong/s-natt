import { find, findAll } from '../lib/dom';
import { batch, FIRST_BATCH, LANES, nextSeed, type Package, route, RULES } from '../lib/maths/triage';
import { counter, speaker } from './shared';

export const PROMPT = 'Select a package to see which rule sent it there.';

const inLane = (p: Package, lane: string, all: boolean): boolean => (all ? lane === 'ai' : route(p).lane === lane);

/** The package that starts selected: one the agent gets, or one it shouldn't have got when it's sent everything. */
export const opening = (packages: Package[], all: boolean): Package | undefined => packages.find((p) => (route(p).lane === 'ai') !== all) ?? packages[0];

export const lanesHtml = (packages: Package[], all: boolean, chosen?: Package): string =>
  LANES.map(
    ({ id, title, when }) =>
      `<div class="${id}"><p class="t" id="lane-${id}">${title}</p><p class="m">${when}</p><ul aria-labelledby="lane-${id}">${packages
        .filter((p) => inLane(p, id, all))
        .map((p) => `<li><button type="button" class="pick" aria-pressed="${p === chosen}">${p.name}</button></li>`)
        .join('')}</ul></div>`,
  ).join('');

export const summary = (packages: Package[], all: boolean): string =>
  `${packages.filter((p) => inLane(p, 'ai', all)).length} of ${packages.length} reach the agent${all ? ', including the ones a rule could have settled' : ''}.`;

export function reason(p: Package, all: boolean): string {
  const { lane, rule, why } = route(p);
  return all && lane !== 'ai' ? `${p.name} went to the agent, but rule ${rule} of ${RULES.length} would have caught it first. ${why}` : `${p.name}: rule ${rule} of ${RULES.length}. ${why}`;
}

export function mount(el: HTMLElement): void {
  const [next, everything] = findAll<HTMLButtonElement>('.row button', el);
  const lanes = find('.lane', el);
  const why = find('[data-why]', el);
  const used = counter('sorter');
  const say = speaker(find('[role=status]', el));
  let seed = FIRST_BATCH;
  let packages = batch(seed);
  let all = false;

  const draw = (): void => {
    const chosen = opening(packages, all);
    const text = chosen ? reason(chosen, all) : '';
    lanes.innerHTML = lanesHtml(packages, all, chosen);
    for (const list of findAll('ul', lanes)) list.className = 'in-up';
    find('[data-sum]', el).textContent = summary(packages, all);
    why.textContent = text;
    everything!.setAttribute('aria-pressed', String(all));
    say(`${summary(packages, all)} ${text}`);
    used();
  };
  next!.onclick = () => {
    seed = nextSeed(seed);
    packages = batch(seed);
    draw();
  };
  everything!.onclick = () => {
    all = !all;
    draw();
  };
  lanes.onclick = (e) => {
    const button = (e.target as Element).closest<HTMLButtonElement>('.pick');
    const chosen = packages.find((p) => p.name === button?.textContent);
    if (!button || !chosen) return;
    for (const b of findAll('.pick', lanes)) b.setAttribute('aria-pressed', String(b === button));
    why.textContent = reason(chosen, all);
    say(reason(chosen, all));
    used();
  };
}
