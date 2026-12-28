import { find, findAll } from '../lib/dom';

// "Open every story" opens and closes all of them, and follows along when they are opened by hand.
const button = find<HTMLButtonElement>('#open-all');
const stories = findAll<HTMLDetailsElement>('#cases details');
const allOpen = () => stories.every((s) => s.open);
const label = () => {
  button.textContent = allOpen() ? 'Close every story' : 'Open every story';
};

button.addEventListener('click', () => {
  const open = !allOpen();
  for (const s of stories) s.open = open;
  label();
});
for (const s of stories) s.addEventListener('toggle', label);
label();
