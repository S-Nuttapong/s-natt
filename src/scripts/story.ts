import { calm, findAll } from '../lib/dom';
import { finish, paint, send, step, toDot, type Dot, type Mouse } from './story-dots';
import { readInk, wordFont, WORDS } from './story-ink';
import { noise, shapes, word, type Area, type Scene, type Spot } from './story-shapes';

const COUNT = 1000;
const STEP = 1000 / 60;

/**
 * One set of dots, seven pictures. The picture follows the words in the middle of the screen.
 *
 * Frames run only while a dot is moving. Off screen, in a hidden tab or with reduced motion there
 * are none: the dots go straight to their places.
 */
export function startStory(root: HTMLElement): void {
  const canvas = root.querySelector('canvas');
  const pen = canvas?.getContext('2d');
  if (!canvas || !pen) return;

  let area: Area = { width: 0, height: 0, beside: true };
  let scene: Scene = 'name';
  let dots: Dot[] = [];
  let mouse: Mouse | undefined;
  /** Unknown until the browser reports it, a moment after loading. */
  let onScreen: boolean | undefined;
  let frame = 0;
  let last = 0;
  let ink = '';
  let hot = '';
  /** Pictures already worked out for this size. */
  const drawn = new Map<Scene, Spot[]>();

  const picture = (s: Scene): Spot[] => {
    const known = drawn.get(s);
    if (known) return known;
    let spots: Spot[];
    if (s === 'name' || s === 'thai') {
      const letters = readInk(WORDS[s]);
      spots = letters ? word(COUNT, area, letters) : noise(COUNT, area);
    } else spots = shapes[s](COUNT, area);
    drawn.set(s, spots);
    return spots;
  };

  const draw = (): void => paint(pen, dots, area.width, area.height, ink, hot);

  const colours = (): void => {
    const style = getComputedStyle(root);
    ink = style.color;
    hot = style.getPropertyValue('--hot');
  };

  const loop = (now: number): void => {
    // A fixed step keeps the speed the same on every screen. The 2ms forgives an uneven clock.
    const steps = Math.min(4, Math.floor((now - last + 2) / STEP));
    frame = 0;
    if (steps > 0) {
      last = Math.max(last + steps * STEP, now - STEP);
      let moving = true;
      for (let i = 0; i < steps && moving; i++) moving = step(dots, mouse);
      draw();
      if (!moving) return;
    }
    frame = requestAnimationFrame(loop);
  };

  const rest = (): void => {
    cancelAnimationFrame(frame);
    frame = 0;
    finish(dots);
    draw();
  };

  const wake = (): void => {
    if (!area.width || onScreen === undefined) return;
    if (calm() || !onScreen || document.hidden) rest();
    else if (!frame) {
      last = performance.now() - STEP;
      frame = requestAnimationFrame(loop);
    }
  };

  const show = (next: Scene): void => {
    scene = next;
    if (!area.width) return;
    send(dots, picture(next), () => Math.floor(Math.random() * 14));
    wake();
  };

  /** Turning a phone changes how tall everything is. Stay with the words the visitor was reading. */
  const keepPlace = (): void => {
    const words = root.querySelector(`[data-scene="${scene}"] > div`);
    if (!words || !onScreen) return;
    const { top, bottom } = words.getBoundingClientRect();
    if (top > innerHeight - 60 || bottom < innerHeight / 2) words.parentElement?.scrollIntoView({ block: 'end' });
  };

  const resize = (): void => {
    const { clientWidth: width, clientHeight: height } = canvas;
    if (!width || !height || (width === area.width && height === area.height)) return;
    const first = !area.width;
    area = { width, height, beside: getComputedStyle(root).getPropertyValue('--beside').trim() === '1' };
    const sharp = Math.min(2, devicePixelRatio || 1);
    canvas.width = Math.round(width * sharp);
    canvas.height = Math.round(height * sharp);
    pen.setTransform(sharp, 0, 0, sharp, 0, 0);
    drawn.clear();
    colours();
    if (first) {
      dots = noise(COUNT, area).map(toDot);
      show(scene);
    } else {
      send(dots, picture(scene), () => 0);
      rest();
      keepPlace();
    }
  };

  // Which words are in the middle of the screen? Created first, so the right picture is ready.
  const reader = new IntersectionObserver(
    (entries) => {
      const now = entries.find((e) => e.isIntersecting)?.target as HTMLElement | undefined;
      const next = now?.dataset['scene'] as Scene | undefined;
      if (next && next !== scene) show(next);
    },
    { rootMargin: '-50% 0px -49% 0px' },
  );
  findAll('[data-scene]', root).forEach((li) => reader.observe(li));

  // The top 82px are behind the header, where nothing can be seen.
  new IntersectionObserver(
    (entries) => {
      const now = entries.at(-1);
      onScreen = now?.isIntersecting ?? false;
      // Past the story, even by skipping it: the last picture waits for anyone who scrolls back up.
      if (now && !onScreen && now.boundingClientRect.top < 0) show('land');
      else wake();
    },
    { rootMargin: '-82px 0px 0px' },
  ).observe(root);
  document.addEventListener('visibilitychange', wake);
  new ResizeObserver(resize).observe(canvas);

  root.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch' || calm()) return;
    const box = canvas.getBoundingClientRect();
    mouse = { x: e.clientX - box.left, y: e.clientY - box.top };
    wake();
  });
  root.addEventListener('pointerleave', () => {
    if (!mouse) return;
    mouse = undefined;
    wake();
  });

  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    colours();
    if (!frame) draw();
  });
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', () => {
    mouse = undefined;
    wake();
  });

  // A picture made of letters is drawn again when its font arrives.
  for (const s of ['name', 'thai'] as const)
    void wordFont(WORDS[s]).then(
      () => {
        if (drawn.delete(s) && scene === s) show(s);
      },
      () => undefined,
    );
}
