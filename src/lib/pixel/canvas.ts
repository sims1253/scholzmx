// A tiny pixel canvas: hard pixels, a few colours and ordered dithering. Colours are
// 0xRRGGBB numbers. It knows nothing of the DOM, so scenes can be drawn anywhere.

/** Ordered-dither threshold for a pixel, 0 to 1: the classic 4 × 4 Bayer matrix. */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
export const threshold = (x: number, y: number): number =>
  ((BAYER[(y & 3) * 4 + (x & 3)] ?? 0) + 0.5) / 16;

/** The step of a colour ramp for a level of 0 to 1, dithered between neighbouring steps. */
export function shade(ramp: readonly number[], level: number, x: number, y: number): number {
  const at = Math.max(0, Math.min(0.9999, level)) * (ramp.length - 1);
  const step = Math.floor(at) + (at % 1 > threshold(x, y) ? 1 : 0);
  return ramp[Math.min(step, ramp.length - 1)] ?? 0;
}

/** A repeatable random number, 0 to 1, for a place on a grid. */
export function hash(x: number, y = 0, seed = 0): number {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(seed, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Smooth noise, 0 to 1. */
export function noise(x: number, y: number, seed = 0): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const ease = (t: number) => t * t * (3 - 2 * t);
  const u = ease(x - x0);
  const v = ease(y - y0);
  const top = hash(x0, y0, seed) * (1 - u) + hash(x0 + 1, y0, seed) * u;
  const foot = hash(x0, y0 + 1, seed) * (1 - u) + hash(x0 + 1, y0 + 1, seed) * u;
  return top * (1 - v) + foot * v;
}

export class PixelCanvas {
  readonly width: number;
  readonly height: number;
  readonly pixels: Uint32Array;

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.pixels = new Uint32Array(width * height);
  }

  set(x: number, y: number, colour: number): void {
    const px = Math.round(x);
    const py = Math.round(y);
    if (px < 0 || py < 0 || px >= this.width || py >= this.height) return;
    // Little-endian RGBA, as ImageData holds it
    this.pixels[py * this.width + px] =
      0xff000000 | ((colour & 0xff) << 16) | (colour & 0xff00) | (colour >>> 16);
  }

  rect(x: number, y: number, w: number, h: number, colour: number): void {
    for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) this.set(x + dx, y + dy, colour);
  }

  /** Rows of characters, each looked up in a palette; a space is see-through. */
  sprite(rows: readonly string[], palette: Readonly<Record<string, number>>, x: number, y: number) {
    rows.forEach((row, dy) => {
      for (let dx = 0; dx < row.length; dx++) {
        const colour = palette[row[dx] ?? ' '];
        if (colour !== undefined) this.set(x + dx, y + dy, colour);
      }
    });
  }

  copy(from: PixelCanvas): void {
    this.pixels.set(from.pixels);
  }
}
