import { shapes } from '../../scripts/story-shapes';

const DOTS = 300;
const RADIUS = 1.5;
const AREA = { width: 300, height: 150, beside: false };

export type Picture = 'tail' | 'gate' | 'shed';

/** One of the home page's pictures as two paths, ink and orange, cropped to the dots. */
export function picture(scene: Picture) {
  const spots = shapes[scene](DOTS, AREA);
  const left = Math.min(...spots.map((s) => s.x)) - RADIUS;
  const top = Math.min(...spots.map((s) => s.y)) - RADIUS;
  const size = (values: number[], from: number) => Math.ceil(Math.max(...values) + RADIUS - from);
  const short = (n: number) => String(Number(n.toFixed(1)));
  // A line of no length with round ends is a dot, in far fewer bytes than a circle.
  const path = (hot: boolean) =>
    spots
      .filter((s) => s.hot === hot)
      .map((s) => `M${short(s.x - left)} ${short(s.y - top)}h0`)
      .join('');
  return {
    width: size(spots.map((s) => s.x), left),
    height: size(spots.map((s) => s.y), top),
    stroke: RADIUS * 2,
    ink: path(false),
    hot: path(true),
  };
}
