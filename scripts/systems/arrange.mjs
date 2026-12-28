/**
 * Finds the order of boxes on a phone with the fewest crossed arrows, and saves it in phone.json.
 * Run it again after adding, removing or connecting parts: node arrange.mjs
 */
import { writeFileSync } from 'node:fs';
import { createServer } from 'vite';
const vite = await createServer({ configFile: false, server: { middlewareMode: true, watch: null, hmr: false } });
const { SYSTEMS } = await vite.ssrLoadModule('/src/lib/systems/index.ts');
const { crossings, faults, place, route, shown, totalLength } = await vite.ssrLoadModule('/src/lib/systems/layout.ts');
await vite.close();

let seed = 7;
const rand = () => (seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 2 ** 32;
const shuffle = (a) =>
  a
    .map((x) => [rand(), x])
    .sort((x, y) => x[0] - y[0])
    .map(([, x]) => x);

function score(system, mode, order) {
  const s = { ...system, phone: { [mode]: order } };
  try {
    const drawn = route(s, mode, true);
    const first = system.flow[mode][0][0];
    const rows = drawn.at[first][1] + drawn.at[first][0] * 0.3;
    return faults(s, mode, true, drawn).length * 100 + crossings(drawn.arrows) * 4 + totalLength(drawn.arrows) + rows;
  } catch {
    return 1e6;
  }
}

const out = {};
for (const system of SYSTEMS) {
  out[system.slug] = {};
  for (const mode of ['now', 'later']) {
    const wide = place(system, mode, false).at;
    const lanes = system.lanes[mode].map(({ at: [x, y, w, h] }) => {
      const ids = shown(system, mode)
        .map((p) => p.id)
        .filter((id) => wide[id][0] >= x && wide[id][0] < x + w && wide[id][1] >= y && wide[id][1] < y + h);
      return ids.length % 2 ? [...ids, null] : ids;
    });
    let best = { cost: Infinity };
    for (let start = 0; start < 14; start++) {
      let order = lanes.map(shuffle);
      let cost = score(system, mode, order);
      for (let better = true; better;) {
        better = false;
        for (let l = 0; l < order.length; l++)
          for (let i = 0; i < order[l].length; i++)
            for (let j = i + 1; j < order[l].length; j++) {
              const next = order.map((a) => [...a]);
              [next[l][i], next[l][j]] = [next[l][j], next[l][i]];
              const c = score(system, mode, next);
              if (c < cost - 1e-9) [order, cost, better] = [next, c, true];
            }
      }
      if (cost < best.cost) best = { order, cost };
    }
    out[system.slug][mode] = best.order;
    console.log(system.slug, mode, best.cost.toFixed(1));
  }
}
writeFileSync(
  new URL('../../src/lib/systems/phone.json', import.meta.url),
  JSON.stringify(out)
    .replace(/("(?:now|later)":)/g, '\n    $1')
    .replace(/("[a-z-]+":)\{/g, '\n  $1{') + '\n',
);
