import { accuracy, asText, ranked } from './board.mjs';
import tailwindcss from '@tailwindcss/vite';
import { readFileSync } from 'node:fs';
import { key } from './sample.mjs';
import run from './run.json' with { type: 'json' };
import first from './recording.json' with { type: 'json' };
import second from './decision.json' with { type: 'json' };

const escape = value => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;');
const score = record => accuracy(key, record.results).at(-1);
const {right, total} = score(run);
const report = `
  <p>${run.model} · ${run.browser} · ${run.computer} · ${run.date.slice(0,10)} UTC</p>
  <table>
    <thead><tr><th scope="col">Expected</th><th scope="col">Correct</th><th scope="col">Accuracy</th></tr></thead>
    <tbody>${accuracy(key, run.results).map(({label, right, total}) =>
      `<tr><th scope="row">${label}</th><td>${right} / ${total}</td><td>${Math.round(right * 100 / total)}%</td></tr>`).join('')}</tbody>
  </table>
  <p>Asking for a quote first gave ${score(first).right}/${total} correct. Asking for a verdict first gave ${score(second).right}/${total}. With examples and a free choice of answer text, Qwen got ${right}/${total}. These are the same jobs used to adjust the prompt, not an independent test.</p>
  <details><summary>Compare every answer with the key</summary>
    ${run.jobs.map(({title, points}, i) => `<h3>${escape(title)}</h3><ul>${points.map((point, j) =>
      `<li>${escape(point)} · expected ${key[i][j]} · got ${run.results[i][j].result}</li>`).join('')}</ul>`).join('')}
  </details>`;

export default {
  cacheDir: './node_modules/.vite',
  plugins: [tailwindcss(), {
    name: 'static-record',
    transformIndexHtml(html) {
      const meta = JSON.parse(readFileSync(new URL('./public/jobs/index.json', import.meta.url), 'utf8'));
      const listings = Array.from({length:Math.ceil(meta.total/meta.pageSize)}, (_,i) =>
        JSON.parse(readFileSync(new URL(`./public/jobs/${i}.json`, import.meta.url), 'utf8'))).flat();
      const fallback = listings.map(job => `<li><a href="${escape(job.url)}" rel="noreferrer">${escape(job.title)} · ${escape(job.company)} · ${job.date} · Remote OK</a></li>`).join('');
      const text = asText(ranked(run.jobs, run.results), run.profile);
      return html.replace('<!--snapshot-->',meta.refreshed).replace('<!--listings-->', fallback).replace('<!--shortlist-->', escape(`Fictional profile and jobs\n${run.profile}\n\n${text}`))
        .replace('<!--report-->', report);
    },
  }],
};
