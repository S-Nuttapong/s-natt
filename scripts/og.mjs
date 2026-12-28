// Draws the share images in public/og/: 1200x630, ink on white with orange, one picture made of dots
// per page. Pages pick one with <Layout og="work">. Run it again after changing a title below.
//
//   node scripts/og.mjs [name ...]
import { mkdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import sharp from 'sharp';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'public/og');
const LIMIT = 100_000;

/** name: [title, line under it, picture]. Public words only. */
const IMAGES = {
  home: ['I’m San, a senior software engineer.', 'I like problems nobody has a recipe for.', 'name'],
  work: ['Problems I’ve worked on', 'What each problem was, and why somebody needed it solved.', 'shed'],
  triage: ['Decide what the agent may touch', 'Sort by rule first. The agent only sees the cases that need code.', 'gate'],
  tools: ['Free tools', 'No accounts. Your data stays in your browser.', 'sliders'],
  'lit-algo': ['lit-algo: is this result real?', 'Or luck, or a peek at the answers? Check it on your own data.', 'leak'],
  'grind-house': ['grind-house', 'A small AI in your browser checks one point at a time and shows the line behind each match.', 'lines'],
  writing: ['Writing', 'What I learned, set out so you can try it too.', 'signal'],
  research: ['Systems you can trust at their worst', 'The average hides the problem.', 'tail'],
  thai: ['Fixing typos in Thai search', 'One wrong character can hide the word you meant.', 'thai'],
  live: ['This site, watched live', 'A promise, how I’d know if I broke it, and what I’d change as more people came.', 'pulse'],
  about: ['The longer version', 'Who I am, and how to write to me.', 'land'],
  talk: ['Web performance in UI framework era', 'National Coding Day, 2023. 25 slides that are also a web app.', 'bundles'],
};

const font = (file) => `url(data:font/woff2;base64,${readFileSync(join(ROOT, 'src/assets/fonts', file)).toString('base64')})`;
const THAI = 'unicode-range:U+0E00-0E7F,U+200C-200D,U+25CC';
const page = ([title, line]) => `<!doctype html><html lang="en"><meta charset="utf-8"><style>
@font-face{font-family:Bai;font-weight:600;src:${font('bai-jamjuree-latin-600-normal.woff2')}}
@font-face{font-family:Bai;font-weight:600;src:${font('bai-jamjuree-thai-600-normal.woff2')};${THAI}}
@font-face{font-family:Anuphan;font-weight:400;src:${font('anuphan-latin-400-normal.woff2')}}
*{margin:0;box-sizing:border-box}
body{width:1200px;height:630px;background:#fff;color:#17120f;position:relative;overflow:hidden}
canvas{position:absolute;left:0;top:0}
div{position:absolute;left:64px;top:64px;bottom:60px;width:500px;display:flex;flex-direction:column}
h1{font:600 64px/1.06 Bai;letter-spacing:-.015em;text-wrap:balance}
p{font:400 28px/1.4 Anuphan;color:#5e534d;margin-top:24px;text-wrap:pretty}
b{font:600 28px/1 Bai;margin-top:auto;padding-top:22px;border-top:6px solid #ff5426;width:260px}
</style><canvas width="1200" height="630"></canvas><div><h1>${title}</h1><p>${line}</p><b>s-natt.dev</b></div></html>`;

/** Runs in the page. The shapes are the ones the home story draws, plus a few for the tools. */
async function draw(kind) {
  await Promise.all([document.fonts.load('600 64px Bai', 'SAN'), document.fonts.load('600 64px Bai', 'คำผิก'), document.fonts.load('400 28px Anuphan', 'a')]);
  await document.fonts.ready;
  const g = document.querySelector('canvas').getContext('2d');
  let seed = 4;
  const u = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const normal = () => Math.sqrt(-2 * Math.log(u() + 1e-9)) * Math.cos(6.283185 * u());
  const [X, Y, W, H] = [624, 84, 512, 462];
  const dot = (x, y, hot = false, r = 3.4, hollow = false) => {
    g.beginPath();
    g.arc(X + x * W, Y + y * H, r, 0, 7);
    g.fillStyle = g.strokeStyle = hot ? '#ff5426' : '#17120f';
    g.lineWidth = 2;
    if (hollow) g.stroke();
    else g.fill();
  };
  const word = (text, size) => {
    const c = Object.assign(document.createElement('canvas'), { width: 640, height: 420 });
    const t = c.getContext('2d', { willReadFrequently: true });
    t.font = `600 ${size}px Bai`;
    t.textAlign = 'center';
    t.textBaseline = 'middle';
    t.fillText(text, 320, 210);
    const d = t.getImageData(0, 0, 640, 420).data;
    const on = (x, y) => d[(Math.round(y) * 640 + Math.round(x)) * 4 + 3] > 128;
    const columns = Array.from({ length: 640 }, (_, x) => Array.from({ length: 420 }, (_, y) => y).some((y) => on(x, y)));
    let cut = columns.lastIndexOf(true);
    while (columns[cut]) cut--;
    const put = [];
    // Dots keep a small distance from each other, so letters stay easy to read.
    for (let k = 0; k < 60000 && put.length < 1000; k++) {
      const [x, y] = [u() * 639, u() * 419];
      if (on(x, y) && !put.some(([a, b]) => (a - x) ** 2 + (b - y) ** 2 < 42)) put.push([x, y]);
    }
    for (const [x, y] of put) dot((x - 320) / 512 + 0.5, (y - 210) / 462 + 0.5, x > cut, 2.9);
  };
  const shapes = {
    name: () => word('SAN', 236),
    // The Thai word for "typo", with a typo in it: ก is the key next to the right one, ด.
    thai: () => word('คำผิก', 212),
    shed() {
      for (let r = 0; r < 15; r++) for (let c = 0; c < 32; c++) if (r < 14 || c < 21) dot(0.06 + (c / 31) * 0.88, (r / 14) * 0.52);
      for (let i = 0; i < 360; i++) {
        const x = normal() * 0.17;
        if (Math.abs(x) < 0.5) dot(0.5 + x, 1 - u() * 0.27 * Math.exp(-x * x * 14), true);
      }
    },
    gate() {
      for (let i = 0; i < 420; i++) {
        const x = u() * 0.4;
        dot(x, 0.5 + (u() - 0.5) * (1 - x * 2) * 0.95);
      }
      for (let i = 0; i < 46; i++) dot(0.46, i / 45);
      for (const [y, spread, n, hot] of [[0.16, 0.15, 220, false], [0.5, 0.05, 70, true], [0.84, 0.1, 130, false]]) for (let i = 0; i < n; i++) dot(0.53 + u() * 0.47, y + (u() - 0.5) * spread, hot);
    },
    sliders() {
      for (const [k, at] of [0.68, 0.3, 0.85].entries()) {
        const y = 0.16 + k * 0.34;
        for (let i = 0; i < 44; i++) if (Math.abs(i / 43 - at) > 0.115) for (const d of [-0.012, 0.012]) dot(i / 43, y + d, false, 3.2);
        // The knob is a round heap of dots.
        for (let ring = 0; ring < 6; ring++) for (let a = 0; a < Math.max(1, ring * 6); a++) dot(at + (Math.cos((a / (ring * 6 || 1)) * 6.283) * ring * 9) / W, y + (Math.sin((a / (ring * 6 || 1)) * 6.283) * ring * 9) / H, true, 4);
      }
    },
    leak() {
      const seen = new Set(Array.from({ length: 200 }, (_, i) => [u(), i]).sort((a, b) => a[0] - b[0]).slice(0, 84).map((v) => v[1]));
      for (let i = 0; i < 196; i++) dot(0.03 + ((i % 14) / 13) * 0.94, 0.03 + (Math.floor(i / 14) / 13) * 0.94, seen.has(i), 11, !seen.has(i) && u() < 0.5);
    },
    lines() {
      const rows = (x0, x1, lengths, hot) => lengths.forEach((n, r) => {
        for (let i = 0; i < Math.round(n * 21); i++) for (const d of [0, 0.022]) dot(x0 + (i / 20) * (x1 - x0), 0.06 + r * 0.125 + d, r === hot, 3.6);
      });
      rows(0, 0.43, [0.8, 1, 0.6, 0.95, 0.7, 0.9, 0.5, 0.75], 3);
      rows(0.57, 1, [0.6, 0.85, 1, 0.7, 0.55, 0.9, 0.8, 0.65], 5);
      // From the line that was asked about to the line that answers it.
      for (let i = 1; i < 9; i++) dot(0.43 + (i / 9) * 0.14, 0.446 + (i / 9) * 0.25, true, 2.6);
    },
    signal() {
      for (let i = 0; i < 380; i++) dot(u(), Math.min(1, Math.max(0, 0.5 + normal() * 0.2)));
      for (let i = 0; i < 300; i++) dot(i / 299, 0.5 - 0.38 * Math.sin((i / 299) * 18.85) * Math.sin((i / 299) * 3.14), true, 4);
    },
    tail() {
      const bars = Array.from({ length: 42 }, (_, i) => {
        const x = (i + 0.7) / 8.5;
        return Math.exp(-(Math.log(x) ** 2) / 0.5) / x + (i > 15 ? 0.05 * (1 - i / 60) : 0);
      });
      const top = Math.max(...bars);
      bars.forEach((v, i) => {
        const n = Math.max(1, Math.round((v / top) * 42));
        for (let j = 0; j < n; j++) dot(i / 41, 1 - j / 42, i > 16);
      });
    },
    // A steady line with two beats: something that is being watched. No numbers, real or not.
    pulse() {
      const line = [[0, 0.5], [0.16, 0.5], [0.2, 0.42], [0.24, 0.5], [0.29, 0.5], [0.33, 0.06], [0.39, 0.92], [0.43, 0.5], [0.6, 0.5], [0.64, 0.42], [0.68, 0.5], [0.72, 0.5], [0.76, 0.2], [0.82, 0.78], [0.86, 0.5], [1, 0.5]];
      for (let i = 1; i < line.length; i++) {
        const [[a, b], [c, d]] = [line[i - 1], line[i]];
        const n = Math.round(Math.hypot((c - a) * W, (d - b) * H) / 9);
        const beat = i >= 5 && i <= 7;
        for (let k = 0; k < n; k++) for (const o of [-5, 5]) dot(a + ((c - a) * k) / n + (Math.abs(d - b) > 0.2 ? o / W : 0), b + ((d - b) * k) / n + (Math.abs(d - b) > 0.2 ? 0 : o / H), beat, 3.6);
      }
    },
    land() {
      for (let r = 0; r < 24; r++)
        for (let c = 0; c < 46; c++) {
          const x = c / 46;
          const z = 0.5 + 0.5 * Math.sin(x * 6.3 + r * 0.28) * Math.cos(x * 2.7 - r * 0.21 + 1);
          dot(x * 1.02, 0.26 + (r / 24) * 0.76 - z * 0.28, z > 0.86);
        }
    },
    bundles() {
      for (let r = 0; r < 34; r++) for (let c = 0; c < 17; c++) dot((c / 16) * 0.42, 1 - r / 34);
      for (let r = 0; r < 7; r++) for (let c = 0; c < 17; c++) dot(0.56 + (c / 16) * 0.42, 1 - r / 34, true);
    },
  };
  shapes[kind]();
}

mkdirSync(OUT, { recursive: true });
const names = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(IMAGES);
const browser = await chromium.launch();
const tab = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
let failed = false;
for (const name of names) {
  if (!IMAGES[name]) throw new Error(`No image called ${name}. There are: ${Object.keys(IMAGES).join(' ')}`);
  await tab.setContent(page(IMAGES[name]));
  await tab.evaluate(draw, IMAGES[name][2]);
  const box = await tab.evaluate(() => [document.querySelector('p').getBoundingClientRect().bottom, document.querySelector('b').getBoundingClientRect().top]);
  const file = join(OUT, `${name}.png`);
  await sharp(await tab.screenshot()).png({ palette: true, colours: 32, compressionLevel: 9, effort: 10 }).toFile(file);
  const size = statSync(file).size;
  const problem = size > LIMIT ? 'TOO BIG' : box[0] > box[1] ? 'TEXT TOO LONG' : '';
  failed ||= Boolean(problem);
  console.log(`${`${name}.png`.padEnd(18)}${(size / 1000).toFixed(1).padStart(6)}KB ${problem}`);
}
await browser.close();
process.exitCode = failed ? 1 : 0;
