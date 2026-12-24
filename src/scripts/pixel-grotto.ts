// Sets the pixel grotto going (src/components/PixelGrotto.astro): hands its canvas to a
// worker, tells it the hour, season and moon, and stops it when nobody is looking.
import { skyAt, type Season, type Sky } from '../lib/pixel/grotto.ts';
import { createHearth, type Hearth } from './hearth-sound.ts';
import type { GrottoMessage } from './pixel-grotto.worker.ts';

const SEASONS: readonly Season[] = ['winter', 'spring', 'summer', 'autumn'];
const isSeason = (value: unknown): value is Season => SEASONS.some((season) => season === value);

/** By torchlight it is night outside; by day the clock says which part of the day. */
function skyNow(): Sky {
  if (document.documentElement.dataset.theme === 'dark') return 'night';
  const sky = skyAt(new Date().getHours());
  return sky === 'night' ? 'day' : sky;
}

/** The season the rest of the page is in, or else the northern one. */
function seasonNow(): Season {
  const { season } = document.documentElement.dataset;
  if (isSeason(season)) return season;
  return SEASONS[Math.floor(((new Date().getMonth() + 1) % 12) / 3)] ?? 'summer';
}

/** 0 new, 0.5 full, counted from the new moon of 6 January 2000. */
const moonNow = (): number =>
  ((Date.now() - Date.UTC(2000, 0, 6, 18, 14)) / 86_400_000 / 29.530588853) % 1;

function init(figure: HTMLElement): void {
  const canvas = figure.querySelector('canvas');
  if (!canvas) return;
  if (!('transferControlToOffscreen' in canvas)) {
    // A browser without canvases for workers gets a still picture.
    figure
      .querySelector('.scene')
      ?.append(Object.assign(new Image(), { src: '/grotto/still.png', alt: '' }));
    return;
  }

  const worker = new Worker(new URL('./pixel-grotto.worker.ts', import.meta.url), {
    type: 'module',
  });
  const send = (message: GrottoMessage, transfer: Transferable[] = []) =>
    worker.postMessage(message, transfer);
  const chosen = (name: string) =>
    figure.querySelector<HTMLInputElement>(`input[name="${name}"]:checked`)?.value;

  let hearth: Hearth | undefined;
  let shown = '';
  const setScene = () => {
    const hour = chosen('grotto-hour');
    const year = chosen('grotto-season');
    const sky =
      hour === 'dawn' || hour === 'day' || hour === 'dusk' || hour === 'night' ? hour : skyNow();
    const season = isSeason(year) ? year : seasonNow();
    if (shown === `${sky} ${season}`) return;
    shown = `${sky} ${season}`;
    figure.dataset.scene = shown;
    send({ scene: { sky, season, moon: moonNow() } });
    hearth?.setScene(sky, season);
  };

  const offscreen = canvas.transferControlToOffscreen();
  send({ canvas: offscreen }, [offscreen]);
  setScene();
  figure.classList.add('is-live');
  figure.addEventListener('change', setScene);
  new MutationObserver(setScene).observe(document.documentElement, {
    attributeFilter: ['data-theme', 'data-season'],
  });

  // An IntersectionObserver would wake the page every frame while the canopy moves, so
  // this looks for itself, and only when something could have changed.
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let moving = false;
  const look = () => {
    const { top, bottom } = canvas.getBoundingClientRect();
    const next = !document.hidden && !reduced.matches && bottom > 0 && top < innerHeight;
    if (next !== moving) send({ moving: next });
    moving = next;
  };
  look();
  addEventListener('scroll', look, { passive: true });
  addEventListener('resize', look, { passive: true });
  document.addEventListener('visibilitychange', look);
  reduced.addEventListener('change', look);

  const listen = figure.querySelector<HTMLButtonElement>('.listen');
  listen?.addEventListener('click', () => {
    if (!hearth) {
      hearth = createHearth(new AudioContext());
      const [sky, season] = shown.split(' ');
      if (isSeason(season)) hearth.setScene(sky === 'night' ? 'night' : 'day', season);
    }
    const on = listen.getAttribute('aria-pressed') !== 'true';
    listen.setAttribute('aria-pressed', String(on));
    hearth.play(on);
  });
}

document.querySelectorAll<HTMLElement>('.pixel-grotto').forEach(init);
