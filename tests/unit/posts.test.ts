import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { splitPost } from '../../src/components/posts/split';

const demos = { lcp: 1, leak: 1 };
const split = (html: string) => splitPost(html, 'a-post', demos);

describe('splitPost', () => {
  it('puts each demo between the text around it', () => {
    expect(split('<p>One</p>\n<p>{{demo:lcp}}</p>\n<p>Two</p>')).toEqual([{ html: '<p>One</p>\n' }, { demo: 'lcp' }, { html: '\n<p>Two</p>' }]);
  });

  it('leaves ids off headings, and changes nothing else about them', () => {
    expect(split('<h2 id="a-very-long-title">A title</h2><h3 id="b">B</h3><p id="keep">C</p>')).toEqual([{ html: '<h2>A title</h2><h3>B</h3><p id="keep">C</p>' }]);
  });

  it('turns links to this site into site links that end in a slash', () => {
    const html = (href: string) => (split(`<p><a href="${href}">x</a></p>`)[0] as { html: string }).html.match(/href="([^"]*)"/)?.[1];
    expect(html('https://s-natt.dev/live')).toBe('/live/');
    expect(html('/tools#aeo')).toBe('/tools/#aeo');
    expect(html('https://s-natt.dev/rss.xml')).toBe('/rss.xml');
    expect(html('https://s-natt.dev.example.com/a')).toBe('https://s-natt.dev.example.com/a');
    expect(html('https://web.dev/articles/vitals')).toBe('https://web.dev/articles/vitals');
  });

  it('stops the build on a demo it doesn’t know, one inside a sentence, or an empty post', () => {
    expect(() => split('<p>{{demo:leek}}</p>')).toThrow('leek');
    expect(() => split('<p>See {{demo:lcp}} here</p>')).toThrow('line of its own');
    expect(() => split(' ')).toThrow('no text');
  });
});

describe('the bundle demo and the experiment', () => {
  it('use the same esbuild version', () => {
    const { tools } = JSON.parse(readFileSync('src/data/bundle.json', 'utf8')) as { tools: string };
    expect(readFileSync('experiments/README.md', 'utf8')).toContain(tools.replace(' ', '@'));
  });
});
