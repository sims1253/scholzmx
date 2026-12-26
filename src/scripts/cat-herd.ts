// Five cats loose along the bottom of the window, and a basket to herd them into. Come at
// them quickly and they run from the pointer; come slowly and they can be petted.
// From the keyboard, Enter pets the cat in focus and the arrow keys shoo it.
import { PixelCanvas } from '../lib/pixel/canvas.ts';
import { BASKET, CAT_HEIGHT, CAT_POSES, CAT_WIDTH, COATS, HEART } from '../lib/pixel/cats.ts';

type Mode = 'walk' | 'sit' | 'sleep' | 'flee' | 'home';

interface Cat {
  readonly element: HTMLElement;
  readonly pace: number;
  mode: Mode;
  /** Left edge, in CSS pixels */
  x: number;
  heading: 1 | -1;
  /** When the cat next changes its mind, on the animation's clock */
  until: number;
}

const FRAMES = [...CAT_POSES.walk, ...CAT_POSES.sit, ...CAT_POSES.blink, ...CAT_POSES.sleep];
const SIT = CAT_POSES.walk.length;
const BLINK = SIT + 1;
const SLEEP = BLINK + 1;

const SCARE_REACH = 130; // How near a hurried pointer frightens a cat, in CSS pixels
const HURRIED = 0.25; // Pointer speed that counts as hurried, in CSS pixels per millisecond
const MAX_ESCAPES = 2; // How often a cat may climb out again; they are cats, but it must end

const between = (low: number, high: number) => low + Math.random() * (high - low);

function picture(width: number, height: number, paint: (canvas: PixelCanvas) => void): string {
  const drawn = new PixelCanvas(width, height);
  paint(drawn);
  const canvas = Object.assign(document.createElement('canvas'), { width, height });
  const image = new ImageData(width, height);
  new Uint32Array(image.data.buffer).set(drawn.pixels);
  canvas.getContext('2d')?.putImageData(image, 0, 0);
  return `url(${canvas.toDataURL()})`;
}

/** Lets the cats out. Returns the way to put them all away again. */
export function releaseCats(): () => void {
  const scale = innerWidth < 640 ? 2 : 3;
  const catWidth = CAT_WIDTH * scale;
  const basketWidth = BASKET.front[0].length * scale;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const layer = document.createElement('div');
  layer.className = 'cat-herd';
  layer.style.setProperty('--px', `${scale}px`);
  const add = (className: string, image?: string) => {
    const element = document.createElement('div');
    element.className = className;
    if (image) element.style.backgroundImage = image;
    layer.append(element);
    return element;
  };
  const sprite = (rows: readonly string[], palette: Readonly<Record<string, number>>) =>
    picture(rows[0]?.length ?? 0, rows.length, (canvas) => canvas.sprite(rows, palette, 0, 0));

  if (!still) add('basket basket-back', sprite(BASKET.back, BASKET.palette));
  const heart = sprite(HEART.rows, HEART.palette);
  const cats = Object.entries(COATS).map(([name, coat], index, all): Cat => {
    const sheet = picture(CAT_WIDTH * FRAMES.length, CAT_HEIGHT, (canvas) =>
      FRAMES.forEach((rows, frame) => canvas.sprite(rows, coat, frame * CAT_WIDTH, 0))
    );
    const room = innerWidth - basketWidth - catWidth;
    const element = document.createElement('button');
    element.type = 'button';
    element.className = 'cat';
    element.style.backgroundImage = sheet;
    const shoo = still ? '' : ', or shoo it with the left and right arrow keys';
    element.setAttribute('aria-label', `Pet the ${name} cat${shoo}`);
    layer.append(element);
    return {
      element,
      pace: between(0.035, 0.06),
      mode: 'walk',
      // Without motion they lie spread along the window; otherwise they stroll in from the left
      x: still ? (room * index) / (all.length - 1) : -catWidth * (1 + index * 1.3),
      heading: 1,
      until: between(2500, 9000),
    };
  });
  if (!still) add('basket', sprite(BASKET.front, BASKET.palette));

  const note = add('cat-note');
  note.setAttribute('role', 'status');
  document.body.append(layer);

  const show = (cat: Cat, frame: number, lift = 0) => {
    cat.element.style.backgroundPositionX = `${-frame * catWidth}px`;
    cat.element.style.transform = `translate(${Math.round(cat.x)}px, ${-lift}px) scaleX(${cat.heading})`;
  };
  let now = 0;
  const change = (cat: Cat, mode: Mode, lasting: number) => {
    cat.mode = mode;
    cat.until = now + lasting;
  };
  const pet = (cat: Cat) => {
    const love = add('cat-heart', heart);
    love.style.left = `${cat.x + catWidth / 2}px`;
    setTimeout(() => love.remove(), 1400);
    if (cat.mode !== 'home') change(cat, 'sit', 4000);
  };

  const listeners = new AbortController();
  const { signal } = listeners;
  let frameRequest = 0;
  const putAway = () => {
    // The focus goes back to what let the cats out, not to the top of the page
    if (layer.contains(document.activeElement)) {
      document.querySelector<HTMLElement>('.herder-button')?.focus({ preventScroll: true });
    }
    listeners.abort();
    cancelAnimationFrame(frameRequest);
    layer.remove();
  };

  for (const cat of cats) cat.element.addEventListener('click', () => pet(cat), { signal });
  if (still) {
    note.textContent = 'Five cats, and every one of them asleep.';
    for (const cat of cats) show(cat, SLEEP);
    return putAway;
  }

  let escapes = 0;
  const home = () => cats.filter((cat) => cat.mode === 'home');
  const count = () => {
    const inside = home().length;
    note.textContent =
      inside === cats.length
        ? 'All five. You are now a herder of cats.'
        : inside === 0
          ? 'Five cats are out. Chase them into the basket.'
          : `${inside} of ${cats.length} in the basket`;
  };

  const settle = (cat: Cat) => {
    change(cat, 'home', Infinity);
    const others = home().filter((other) => other !== cat);
    const full = others.length === cats.length - 1;
    const runaway = others[Math.floor(Math.random() * others.length)];
    if (runaway && !full && escapes < MAX_ESCAPES && Math.random() < 0.35) {
      escapes++;
      runaway.x = innerWidth - basketWidth - catWidth;
      runaway.heading = -1;
      change(runaway, 'flee', 1200);
    }
    count();
  };

  /** A frightened cat runs from the pointer; a cornered one dashes past it. */
  const scare = (x: number, y: number) => {
    if (y < innerHeight - CAT_HEIGHT * scale - SCARE_REACH) return;
    for (const cat of cats) {
      const away = cat.x + catWidth / 2 - x;
      if (cat.mode === 'home' || Math.abs(away) > SCARE_REACH) continue;
      if (cat.mode !== 'flee') cat.heading = away < 0 && cat.x > 4 ? -1 : 1;
      change(cat, 'flee', between(500, 1100));
    }
  };

  let last = { x: 0, y: 0, time: 0 };
  addEventListener(
    'pointermove',
    ({ clientX: x, clientY: y, timeStamp: time }) => {
      const elapsed = time - last.time;
      if (elapsed < 30) return;
      if (elapsed < 200 && Math.hypot(x - last.x, y - last.y) / elapsed > HURRIED) scare(x, y);
      last = { x, y, time };
    },
    { passive: true, signal }
  );
  addEventListener(
    'pointerdown',
    ({ clientX, clientY, target }) => {
      // A press on a cat is a pat, not a fright
      if (!cats.some((cat) => cat.element === target)) scare(clientX, clientY);
    },
    { passive: true, signal }
  );
  layer.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    const cat = cats.find(({ element }) => element === event.target);
    if (!cat || cat.mode === 'home') return;
    event.preventDefault();
    cat.heading = event.key === 'ArrowLeft' ? -1 : 1;
    change(cat, 'flee', 700);
  });

  const decide = (cat: Cat) => {
    const roll = Math.random();
    if (cat.mode === 'sit' && roll < 0.35) change(cat, 'sleep', between(5000, 12000));
    else if (cat.mode !== 'walk' || roll < 0.3) {
      if (cat.x > 0) cat.heading = Math.random() < 0.5 ? -1 : 1;
      change(cat, 'walk', between(2500, 8000));
    } else change(cat, 'sit', between(2000, 6000));
  };

  const step = (cat: Cat, elapsed: number) => {
    const slot = home().indexOf(cat);
    if (slot >= 0) {
      cat.x = innerWidth - basketWidth + (2 + slot * 5) * scale;
      cat.heading = 1;
      show(cat, now % 4100 > 3950 - slot * 200 ? BLINK : SIT, 5 * scale);
      return;
    }
    if (now > cat.until) decide(cat);
    if (cat.mode === 'sit') return show(cat, now % 3700 > 3550 ? BLINK : SIT);
    if (cat.mode === 'sleep') return show(cat, SLEEP + (now % 2600 > 1300 ? 1 : 0));

    const speed = cat.mode === 'flee' ? cat.pace * 6 : cat.pace;
    cat.x += cat.heading * speed * elapsed;
    const basket = innerWidth - basketWidth - catWidth * 0.4;
    if (cat.x < 0 && cat.heading < 0) cat.heading = 1;
    if (cat.x > basket) {
      // Only a chased cat ends up in the basket; a strolling one thinks better of it
      if (cat.mode === 'flee') return settle(cat);
      cat.heading = -1;
    }
    show(cat, Math.floor((now * speed) / 9) % CAT_POSES.walk.length);
  };

  let previous: number | undefined;
  const tick = (time: number) => {
    // A tab that was hidden picks up where it left off
    const elapsed = Math.min(time - (previous ?? time), 50);
    previous = time;
    now += elapsed;
    for (const cat of cats) step(cat, elapsed);
    frameRequest = requestAnimationFrame(tick);
  };
  count();
  frameRequest = requestAnimationFrame(tick);
  return putAway;
}
