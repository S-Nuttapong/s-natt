// Both standalone pages send only a total, never the pasted text or a visitor ID.
export function watchRuns(tool) {
  if (navigator.webdriver || navigator.globalPrivacyControl || navigator.doNotTrack === '1') return;
  if (location.protocol !== 'https:' || !location.hostname.endsWith('.netlify.app') || location.hostname.includes('--')) return;
  let runs = 0;
  addEventListener(`${tool}:run`, () => { runs = Math.min(200, runs + 1); });
  function flush() {
    if (!runs) return;
    const body = JSON.stringify({ r: { [tool]: runs } });
    runs = 0;
    fetch('https://s-natt.dev/api/count', {
      method: 'POST', mode: 'no-cors', credentials: 'omit', referrerPolicy: 'strict-origin',
      keepalive: true, body,
    }).catch(() => {});
  }
  addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
}
