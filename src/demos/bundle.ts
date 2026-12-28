import { calm, find, findAll } from '../lib/dom';
import { counter } from './shared';

export function mount(el: HTMLElement): void {
  const buttons = findAll<HTMLButtonElement>('button', el);
  const sets = findAll('.set', el);
  const library = find('.lib', el);
  const used = counter('bundle');
  buttons.forEach((b, k) => {
    b.onclick = () => {
      buttons.forEach((x, i) => x.setAttribute('aria-pressed', String(i === k)));
      sets.forEach((s, i) => (s.hidden = i !== k));
      library.hidden = k !== sets.length - 1;
      if (!calm()) for (const bar of findAll('i', sets[k])) bar.animate([{ width: 0 }, { width: bar.style.width }], { duration: 600, easing: 'cubic-bezier(.2,.7,.2,1)' });
      used();
    };
  });
}
