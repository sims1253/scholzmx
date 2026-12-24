// Draws the pixel grotto off the main thread, so the page it hangs on stays idle.
import { createGrotto, type Grotto, type Season, type Sky } from '../lib/pixel/grotto.ts';

export interface GrottoMessage {
  /** Sent once, first */
  canvas?: OffscreenCanvas;
  scene?: { sky: Sky; season: Season; moon: number };
  /** Whether anyone is looking; a still scene is drawn once and left */
  moving?: boolean;
}

// Pixel art moves in steps: twelve drawings a second is plenty for a fire.
const FRAME_MS = 1000 / 12;

let context: OffscreenCanvasRenderingContext2D | null = null;
let grotto: Grotto | undefined;
let timer: ReturnType<typeof setInterval> | undefined;
// The scene's own clock, which stands still while nobody looks. It starts late enough for
// the fire to be burning.
let time = 5000;

function draw(): void {
  if (!context || !grotto) return;
  const { pixels, width, height } = grotto.frame(time);
  const image = context.createImageData(width, height);
  new Uint32Array(image.data.buffer).set(pixels);
  context.putImageData(image, 0, 0);
}

addEventListener('message', ({ data }: MessageEvent<GrottoMessage>) => {
  if (data.canvas) context = data.canvas.getContext('2d', { alpha: false });
  if (data.scene) {
    grotto = createGrotto(data.scene.sky, data.scene.season, data.scene.moon);
    draw();
  }
  if (data.moving === undefined) return;
  clearInterval(timer);
  timer = data.moving
    ? setInterval(() => {
        time += FRAME_MS;
        draw();
      }, FRAME_MS)
    : undefined;
});
