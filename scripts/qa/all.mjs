// A full local pass, one check after another, with a table at the end. The public build gets every
// check. The review build, when given, gets the ones that look at pages. Exit code 1 if any failed.
//
//   node scripts/qa/all.mjs <public folder> [review folder] [--skip=lighthouse,sheets] [--port=4417]
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { args, list, OUT, ROOT, usage } from './lib.mjs';

const flags = args();
const [open, review] = flags._;
if (!open) usage(import.meta.url);
const skip = list(flags.skip, []);
const port = flags.port ?? 4417;

const steps = [
  ...['size', 'links', 'deploy-check', 'audit', 'a11y', 'controls'].map((t) => [t, 'public', open]),
  ...(review ? ['audit', 'a11y', 'controls', 'links'].map((t) => [t, 'review', review]) : []),
  ['e2e', 'public', open],
  // Alone and before the pictures, so nothing else uses the processor.
  ['lighthouse', 'public', open],
  ['sheets', 'public', open],
  ...(review ? [['sheets', 'review', review]] : []),
].filter(([t]) => !skip.includes(t));

const table = [];
for (const [tool, build, dir] of steps) {
  console.log(`\n=== ${tool}, ${build} build`);
  const start = Date.now();
  const more = tool === 'sheets' ? [`--name=${build}`] : [`--json=${join(OUT, `${tool}-${build}.json`)}`, ...(tool === 'links' && build === 'review' ? ['--no-outside'] : [])];
  const [cmd, argv, env] = tool === 'e2e' ? ['npx', ['playwright', 'test', '--reporter=line'], { SITE_DIR: dir, PORT: String(port) }] : [process.execPath, [join(ROOT, `scripts/qa/${tool}.mjs`), dir, `--port=${port}`, ...more], {}];
  const code = await new Promise((done) => spawn(cmd, argv, { cwd: ROOT, stdio: 'inherit', env: { ...process.env, ...env } }).on('close', done));
  table.push({ tool, build, code, seconds: Math.round((Date.now() - start) / 1000) });
}
console.log('');
for (const t of table) console.log(`${t.code ? 'FAIL' : 'ok  '} ${t.tool.padEnd(11)} ${t.build.padEnd(7)} ${String(t.seconds).padStart(4)}s`);
console.log(`Results: ${OUT}`);
process.exitCode = table.some((t) => t.code) ? 1 : 0;
