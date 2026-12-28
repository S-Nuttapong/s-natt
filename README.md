# s-natt.dev

The source of [s-natt.dev](https://s-natt.dev): a static [Astro](https://astro.build) site with demos in plain TypeScript, three small Netlify functions that count tool runs and load times, and a talk from 2023 that still works at its old address.

```sh
npm install
npm run dev      # work on it
npm run build    # the public site, in dist/
npm test         # the maths behind the demos, and what the site may say
npm run check    # types
npx playwright test                # smoke tests in three browsers, after a build
node scripts/serve.mjs dist 4321   # serve dist/ with the same headers as the real site
```

`npm run sync`, `npm run review` and `npm run gate` read private notes that aren't in this repo, so they only do something on my computer.

- `src/demos/` has the interactive parts. The maths is in `src/lib/`, so it can be tested without a browser.
- `netlify/` counts tool runs and load times, without cookies or anything that identifies a visitor. See [the live page](https://s-natt.dev/live/).
- `experiments/` has the scripts behind the numbers on the site. Run them and prove me wrong.
- `public/national-coding-day/` is the talk, kept as it was built in 2023, apart from three small fixes, page titles and link previews. Its source is at commit `88530a0`.
- Fonts are Bai Jamjuree and Anuphan, both under the SIL Open Font License.
