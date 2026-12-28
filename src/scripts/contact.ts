import { find } from '../lib/dom';

// Without this script the form still posts to Netlify and lands on /about/thanks/.
const form = find<HTMLFormElement>('#contact');
const button = find<HTMLButtonElement>('button', form);
const status = find('#contact-status', form);
let sending = false;

/** Shows the result in one go, so it is announced once, and brings it into view. */
const say = (...parts: (string | Node)[]) => {
  status.replaceChildren(...parts);
  status.scrollIntoView({ block: 'nearest' });
};

const failed = () => {
  if (!navigator.onLine) {
    say('You seem to be offline, so this wasn’t sent. Your message is still here. Try again when you’re connected.');
    return;
  }
  const sorry = 'Sorry, that didn’t reach me. Something is wrong with my form, not with what you wrote. Your message is still here.';
  const url = status.dataset['linkedin'];
  if (!url) return say(sorry);
  const link = document.createElement('a');
  link.href = url;
  link.textContent = 'write to me on LinkedIn';
  say(`${sorry} You can copy it and `, link, ' instead.');
};

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (sending) return;
  sending = true;
  button.setAttribute('aria-disabled', 'true');
  say('Sending…');
  const body = new URLSearchParams();
  for (const [k, v] of new FormData(form)) if (typeof v === 'string') body.append(k, v);
  try {
    const res = await fetch(form.action, { method: 'POST', body, signal: AbortSignal.timeout(15_000) });
    if (!res.ok) throw new Error(String(res.status));
    form.reset();
    say('Sent. Thank you for writing.');
  } catch {
    failed();
  } finally {
    sending = false;
    button.removeAttribute('aria-disabled');
  }
});
