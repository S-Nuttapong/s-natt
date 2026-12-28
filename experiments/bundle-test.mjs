// What does one import really cost? Bundles small files with esbuild and Rollup, and prints the sizes.
// How to run it: see README.md.
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import * as esbuild from 'esbuild';
import { rollup } from 'rollup';
import commonjs from '@rollup/plugin-commonjs';
import resolve from '@rollup/plugin-node-resolve';
import terser from '@rollup/plugin-terser';

const DIR = 'bundle-test-files';
const QUERIES = 300;

// Start clean, and say that these files are ES modules. Newer versions of `npm init` write
// "type": "commonjs". esbuild then wraps every file, and can't drop unused code from any of them.
rmSync(DIR, { recursive: true, force: true });
mkdirSync(DIR);
writeFileSync(`${DIR}/package.json`, '{ "type": "module" }');

async function withEsbuild(file) {
  const { outputFiles } = await esbuild.build({ entryPoints: [file], bundle: true, minify: true, format: 'esm', write: false, logLevel: 'error', tsconfigRaw: '{}' });
  return outputFiles[0].contents;
}

async function withRollup(file) {
  const bundle = await rollup({ input: file, plugins: [resolve(), commonjs(), terser()], onwarn() {} });
  const { output } = await bundle.generate({ format: 'es' });
  return Buffer.from(output[0].code);
}

const kb = (n) => (n / 1000).toFixed(1).padStart(6);
const sizes = (code) => `${kb(code.length)} ${kb(gzipSync(code).length)}`;

async function measure(name, code) {
  const file = `${DIR}/${name.replace(/\W+/g, '-')}.js`;
  writeFileSync(file, code);
  console.log(`  ${name.padEnd(44)} ${sizes(await withEsbuild(file))}   ${sizes(await withRollup(file))}`);
}

const group = (title) => console.log(`\n${title}`);

console.log(`${' '.repeat(47)}   esbuild          Rollup\n${' '.repeat(47)}  min   gzip     min   gzip   (KB)`);

group('One debounce function');
await measure('from lodash', "import { debounce } from 'lodash'; console.log(debounce)");
await measure('from lodash/debounce', "import debounce from 'lodash/debounce'; console.log(debounce)");
await measure('from lodash-es', "import { debounce } from 'lodash-es'; console.log(debounce)");

group('Format one date');
await measure('with Moment', "import moment from 'moment'; console.log(moment().format('D MMM YYYY'))");
await measure('with date-fns', "import { format } from 'date-fns'; console.log(format(new Date(), 'd MMM yyyy'))");
await measure('with the browser', "console.log(new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date()))");

// Generated queries, the way a code generator writes them. Each version imports one of 300.
const query = (i) => `query Op${i}($id: ID!) { node${i}(id: $id) { id name createdAt updatedAt items { id title price currency stock tags { id label } } } }`;
const useOne = (from) => `import { Op7 } from '${from}'; console.log(Op7)`;
const each = (f) => Array.from({ length: QUERIES }, (_, i) => f(i));
const GQL = "import gql from 'graphql-tag';\n";

/** Writes one file per query, plus an index.js that re-exports them all. */
function split(folder, body, settings = {}) {
  mkdirSync(`${DIR}/${folder}`);
  writeFileSync(`${DIR}/${folder}/package.json`, JSON.stringify({ type: 'module', ...settings }));
  each((i) => writeFileSync(`${DIR}/${folder}/op${i}.js`, body(i)));
  writeFileSync(`${DIR}/${folder}/index.js`, each((i) => `export * from './op${i}.js';`).join('\n'));
}
const tagged = (i) => `${GQL}export const Op${i} = gql\`${query(i)}\`;\n`;

writeFileSync(`${DIR}/generated.js`, GQL + each((i) => `export const Op${i} = gql\`${query(i)}\`;`).join('\n'));
split('split', tagged);
split('promised', tagged, { sideEffects: false });
split('pure', (i) => `${GQL}export const Op${i} = /* @__PURE__ */ gql(\`${query(i)}\`);\n`);
split('text', (i) => `export const Op${i} = \`${query(i)}\`;\n`);

group('One of 300 generated queries');
await measure('the library alone', `${GQL}console.log(gql)`);
await measure('one big file', useOne('./generated.js'));
await measure('300 files, import the one you need', useOne('./split/op7.js'));
await measure('300 files and an index', useOne('./split/index.js'));
await measure('same, with sideEffects: false', useOne('./promised/index.js'));

group('Why the index alone saves nothing: is it the function call in each file?');
await measure('same index, each call marked as pure', useOne('./pure/index.js'));
await measure('same index, plain text and no calls', useOne('./text/index.js'));
