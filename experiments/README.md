# Experiments

Two small scripts behind the numbers on [s-natt.dev](https://s-natt.dev/). Run them yourself. If you get something different, tell me through the form on the site.

## bundle-test.mjs: what does one import really cost?

It bundles and minifies small files with esbuild and with Rollup, then prints each size in KB, before and after gzip.

Copy the script into an empty folder, then:

```sh
npm init -y
npm i esbuild@0.28.2 rollup@5.2.1 @rollup/plugin-node-resolve@16.1.0 @rollup/plugin-commonjs@29.1.2 @rollup/plugin-terser@1.1.0 lodash@4.18.1 lodash-es@4.18.1 moment@2.31.0 date-fns@4.4.0 graphql@17.1.0 graphql-tag@2.13.0
node bundle-test.mjs
```

What to look for:

- How much of a library arrives when you ask for one function, and how the file format changes that.
- What happens when 300 generated queries move from one file into 300. On its own, that saves nothing. The last two rows test the reason: take away the function call in each file, or mark it as pure, and the extra size goes.

The files it makes are tiny, so your own app will give different numbers.

## stats.py: how easily luck looks like a result

```sh
python3 stats.py
```

It needs only the standard library, and prints the same numbers every time. It covers:

- What goes wrong when you average the 95th percentiles of several servers.
- How often a page meets a slow call when it makes many calls.
- How many answers you need before a small change means anything.
- What a model scores on random answers when part of the test leaks into its training data.
- The best score you should expect when many models are only guessing.

The data is simulated. No real visitors, customers or patients are in it.

Last run in December 2026, with Node 24 and Python 3.14.
