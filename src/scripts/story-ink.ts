import type { Ink } from './story-shapes';

const WIDTH = 400;
const HEIGHT = 260;

/**
 * The two pictures made of letters. The end of each word is drawn in orange. The Thai one is the word
 * for a typo, คำผิด, with a typo: ก is the key next to ด.
 */
export const WORDS = {
  name: { start: 'SA', end: 'N', font: '600 176px "Bai Jamjuree", sans-serif' },
  thai: { start: 'คำผิ', end: 'ก', font: '600 150px "Bai Jamjuree", Anuphan, sans-serif' },
} as const;

/** Draws a word off screen and lists the pixels it covers. Undefined when the browser won't say. */
export function readInk({ start, end, font }: (typeof WORDS)[keyof typeof WORDS]): Ink | undefined {
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const pen = canvas.getContext('2d', { willReadFrequently: true });
  if (!pen) return undefined;
  pen.font = font;
  pen.textBaseline = 'middle';
  const left = (WIDTH - pen.measureText(start + end).width) / 2;
  pen.fillText(start + end, left, HEIGHT / 2);
  const { data } = pen.getImageData(0, 0, WIDTH, HEIGHT);
  const points: Ink['points'] = [];
  for (let y = 0; y < HEIGHT; y += 2) for (let x = 0; x < WIDTH; x += 2) if ((data[(y * WIDTH + x) * 4 + 3] ?? 0) > 128) points.push([x, y]);
  return points.length ? { width: WIDTH, height: HEIGHT, points, lastLetter: left + pen.measureText(start).width } : undefined;
}

/** Resolves when a word can be drawn in its real font. */
export const wordFont = ({ start, end, font }: (typeof WORDS)[keyof typeof WORDS]): Promise<unknown> => document.fonts.load(font, start + end);
