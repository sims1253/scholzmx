// Draws the country around the grotto: one small landscape for each section of the site,
// in pen first and then in watercolour, for src/components/Country.astro.
//
//   node scripts/draw-country.mjs
//
// Each picture is one file in public/grotto/ with two halves: on top the washes, in colour
// on clear ground, and below them the pen lines, a mask that CSS fills with the page's
// ink. So both lie on the page's own paper by day and by torchlight. Everything is seeded; rerunning the script
// reproduces the committed files.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';

const TARGET = 'public/grotto';
const WIDTH = 640;
const HEIGHT = 240;
const SCALE = 2; // Pixels per unit
const W = WIDTH * SCALE;
const H = HEIGHT * SCALE;
const GROUND = 196; // Where the places stand

// ===== Chance and noise =====

const mulberry = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const hash = (x, y, seed) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const noise = (x, y, seed) => {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const u = (x - x0) ** 2 * (3 - 2 * (x - x0));
  const v = (y - y0) ** 2 * (3 - 2 * (y - y0));
  const top = hash(x0, y0, seed) * (1 - u) + hash(x0 + 1, y0, seed) * u;
  const foot = hash(x0, y0 + 1, seed) * (1 - u) + hash(x0 + 1, y0 + 1, seed) * u;
  return top * (1 - v) + foot * v;
};

// ===== Pigments: what a full brush of each looks like on white paper =====

const PIGMENT = {
  sky: '#a9c6cf',
  blue: '#7fa3b5',
  far: '#a9bcae',
  green: '#a3b56b',
  moss: '#7c9150',
  leaf: '#8ba35a',
  tansy: '#ecc04a',
  ochre: '#d9a860',
  rust: '#c4643f',
  brick: '#b8503f',
  wood: '#b98d5e',
  plaster: '#efdfba',
  stone: '#c3b9a4',
  shade: '#8d93a3',
  pumpkin: '#e08a3a',
  grey: '#6f6f6f', // Leaves clear black: a mask
};
const absorbs = (hex) =>
  [1, 3, 5].map((at) => -Math.log(Math.max(parseInt(hex.slice(at, at + 2), 16) / 255, 0.02)));

// ===== The sheet: pen lines and washes, laid down in order =====

class Sheet {
  constructor(seed) {
    this.random = mulberry(seed);
    this.seed = seed;
    this.pen = [];
    this.washes = [];
  }

  between(low, high) {
    return low + this.random() * (high - low);
  }

  /** A line as a hand draws it: it wanders a little, and presses harder here and there. */
  line(points, { width = 1, wobble = 0.6, closed = false, gaps = 0 } = {}) {
    const path = closed ? [...points, points[0]] : points;
    const drawn = [];
    for (let i = 0; i < path.length - 1; i++) {
      const [ax, ay] = path[i];
      const [bx, by] = path[i + 1];
      const steps = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / 5));
      for (let s = i ? 1 : 0; s <= steps; s++) {
        const t = s / steps;
        drawn.push([
          ax + (bx - ax) * t + this.between(-wobble, wobble),
          ay + (by - ay) * t + this.between(-wobble, wobble),
        ]);
      }
    }
    const phase = this.between(0, 50);
    for (let i = 0; i < drawn.length - 1; i++) {
      if (gaps && noise(phase + i / 5, 0, this.seed) < gaps) continue;
      const press = width * (0.65 + noise(phase + i / 3, 9, this.seed) * 0.7);
      const [a, b] = [drawn[i], drawn[i + 1]].map((p) => p.map((v) => v.toFixed(2)).join(' '));
      this.pen.push(`<path d="M${a}L${b}" stroke-width="${press.toFixed(2)}"/>`);
    }
  }

  /** Something solid: it hides what was drawn behind it, then gets its outline and colour. */
  solid(points, { wash, strength = 1, outline = true, ...line } = {}) {
    const d = `M${points.map((p) => p.map((v) => v.toFixed(2)).join(' ')).join('L')}Z`;
    this.pen.push(`<path d="${d}" fill="#fff" stroke="none"/>`);
    this.washes.push({ d, wash, strength, hides: true });
    if (outline) this.line(points, { closed: true, ...line });
  }

  /** A loose wash over whatever is there. */
  wash(points, wash, strength = 1) {
    const d = `M${points.map((p) => p.map((v) => v.toFixed(2)).join(' ')).join('L')}Z`;
    this.washes.push({ d, wash, strength, hides: false });
  }

  blob(x, y, rx, ry, steps = 22, rough = 0.12) {
    return Array.from({ length: steps }, (_, i) => {
      const angle = (i / steps) * Math.PI * 2;
      const r = 1 + this.between(-rough, rough);
      return [x + Math.cos(angle) * rx * r, y + Math.sin(angle) * ry * r];
    });
  }

  /** Parallel strokes across a rectangle, for the side away from the sun. */
  hatch(x, y, w, h, gap = 3) {
    for (let at = x + gap / 2; at < x + w; at += gap)
      this.line(
        [
          [at + this.between(-0.5, 0.5), y + this.between(0, h * 0.15)],
          [at + this.between(-0.8, 0.4), y + h * this.between(0.75, 1)],
        ],
        { width: 0.55, wobble: 0.25 }
      );
  }
}

// ===== What stands in the country =====

/** A ridge of hills, tapering out at both ends, hatched down its shaded side. */
function hills(s, { from, to, foot, height, seed, wash, strength = 0.8, detail = 1 }) {
  const top = (x) => {
    const t = (x - from) / (to - from);
    const taper = Math.min(1, t * 4, (1 - t) * 4) ** 0.8;
    const bumps = noise(x / 62, seed, 5) * 0.7 + noise(x / 21, seed, 6) * 0.3;
    return foot - Math.max(0, height * taper * (0.25 + bumps));
  };
  const ridge = [];
  for (let x = from; x <= to; x += 4) ridge.push([x, top(x)]);
  s.solid([...ridge, [to, foot + 6], [from, foot + 6]], { wash, strength, outline: false });
  s.line(ridge, { width: 1.05 * detail, wobble: 0.7, gaps: 0.2 });
  for (let x = from + 6; x < to - 6; x += s.between(2, 4.4) / detail) {
    const slope = top(x + 5) - top(x - 5); // Falling to the right: away from the sun
    if (slope < 0.8) continue;
    const rows = Math.min(3, 1 + Math.floor(slope / 3));
    for (let row = 0; row < rows; row++) {
      const y = top(x) + 2 + row * 9 + s.between(0, 5);
      const length = Math.min(12, 4 + slope * 1.4) * s.between(0.6, 1);
      if (y + length > foot + 4) continue;
      s.line(
        [
          [x, y],
          [x + length * 0.5, y + length * 0.55],
          [x + length * 0.75, y + length],
        ],
        {
          width: 0.6 * detail,
          wobble: 0.3,
        }
      );
    }
  }
  return top;
}

function roundTree(s, x, y, size, wash = 'leaf') {
  s.solid(
    [
      [x - size * 0.09, y],
      [x - size * 0.05, y - size * 0.6],
      [x + size * 0.07, y - size * 0.6],
      [x + size * 0.1, y],
    ],
    { wash: 'wood', width: 0.8, wobble: 0.3 }
  );
  const heads = [
    [-0.24, -0.72, 0.3],
    [0.24, -0.76, 0.3],
    [0, -1.02, 0.34],
    [0.03, -0.72, 0.3],
  ];
  for (const [dx, dy, r] of heads)
    s.solid(s.blob(x + dx * size, y + dy * size, r * size, r * size * 0.92, 18, 0.1), {
      wash,
      strength: s.between(0.7, 1.15),
      width: 0.85,
      wobble: 0.8,
      gaps: 0.18,
    });
  for (let i = 0; i < size * 0.9; i++) {
    const a = s.between(-0.9, 1.4);
    const r = s.between(0.12, 0.44) * size;
    const [lx, ly] = [x + Math.cos(a) * r, y - size * 0.78 + Math.sin(a) * r * 0.8];
    s.line(
      [
        [lx, ly],
        [lx + 1.5, ly + 1.6],
        [lx + 3, ly + 0.4],
      ],
      { width: 0.55, wobble: 0.2 }
    );
  }
}

function fir(s, x, y, size) {
  const side = (sign) =>
    [0.95, 0.72, 0.74, 0.46, 0.49, 0.18].map((up, i) => [
      x + sign * size * [0.03, 0.15, 0.08, 0.22, 0.12, 0.28][i],
      y - up * size,
    ]);
  s.line(
    [
      [x, y],
      [x, y - size * 0.2],
    ],
    { width: 1.4 }
  );
  s.solid([[x, y - size], ...side(1), ...side(-1).reverse()], {
    wash: 'moss',
    strength: 1.1,
    width: 0.8,
    wobble: 0.5,
  });
  for (let i = 0; i < size / 3; i++) {
    const up = s.between(0.25, 0.8);
    s.line(
      [
        [x + size * 0.02, y - up * size],
        [x + size * 0.02 + (1 - up) * size * 0.2, y - up * size + 2.5],
      ],
      { width: 0.55, wobble: 0.2 }
    );
  }
}

/** Grass, stones and flowers along the ground, thinning out to the sides. */
function meadow(s, from, to, y, { tansy = 0.12 } = {}) {
  for (let x = from; x < to; x += s.between(3, 11)) {
    const inward = Math.min(1, (x - from) / 90, (to - x) / 90);
    if (s.random() > 0.25 + inward * 0.7) continue;
    const base = y + s.between(-2, 26) * inward;
    const kind = s.random();
    if (kind < tansy) {
      const tall = s.between(9, 15);
      s.line(
        [
          [x, base],
          [x + 1, base - tall],
        ],
        { width: 0.7, wobble: 0.4 }
      );
      s.line(
        [
          [x + 0.5, base - tall * 0.5],
          [x + 4, base - tall * 0.8],
        ],
        { width: 0.55, wobble: 0.3 }
      );
      for (const [dx, dy] of [
        [1, -tall],
        [4.4, -tall * 0.84],
        [-2, -tall * 0.9],
      ])
        s.solid(s.blob(x + dx, base + dy, 2.2, 1.6, 8, 0.1), {
          wash: 'tansy',
          strength: 1.5,
          width: 0.6,
          wobble: 0.2,
        });
    } else if (kind > 0.93) {
      s.solid(s.blob(x, base, s.between(3, 6), s.between(2, 3), 10, 0.12), {
        wash: 'stone',
        width: 0.7,
        wobble: 0.3,
      });
    } else
      for (let i = 0; i < 3; i++)
        s.line(
          [
            [x + i * 1.4, base],
            [x + i * 1.7 + s.between(-2, 2), base - s.between(3, 8)],
          ],
          { width: 0.55, wobble: 0.3 }
        );
  }
}

/** A wall with a gabled roof, leaning as old houses do. Returns places to hang things on. */
function house(
  s,
  { x, y, w, h, lean = 0, roof = 'rust', wall = 'plaster', pitch = 0.75, planks = false }
) {
  const peak = h + w * pitch * 0.5;
  const at = (dx, up) => [x + dx * w + lean * up, y - up];
  s.solid([at(0, 0), at(0.02, h), at(0.5, peak), at(0.98, h), at(1, 0)], {
    wash: wall,
    strength: 0.9,
    width: 1.15,
  });
  // Seen a little from the side: the long roof runs back to the right
  const deep = w * 0.75;
  const back = (dx, up) => {
    const [px, py] = at(dx, up);
    return [px + deep, py - deep * 0.1];
  };
  s.solid([at(1, 0), at(0.98, h), back(0.98, h), back(1, 0)], {
    wash: wall,
    strength: 1.35,
    width: 1.05,
  });
  s.wash([at(1, 0), at(0.98, h), back(0.98, h), back(1, 0)], 'shade', 0.45);
  s.hatch(x + w + lean * h * 0.5 + 1, y - h * 0.92, deep - 2, h * 0.3, 3);
  s.solid([at(0.45, peak + 3), at(1.12, h - 5), back(1.12, h - 5), back(0.45, peak + 3)], {
    wash: roof,
    strength: 1.1,
    width: 1.15,
  });
  s.line([at(0.45, peak + 3), at(-0.12, h - 5)], { width: 2 });
  for (let row = 1; row < 5; row++) {
    const t = row / 5;
    const mixAt = (a, b) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    const [a, b] = [
      mixAt(at(0.45, peak + 3), at(1.12, h - 5)),
      mixAt(back(0.45, peak + 3), back(1.12, h - 5)),
    ];
    s.line([a, b], { width: 0.6, wobble: 0.7, gaps: 0.25 });
  }
  if (planks)
    for (let dx = 0.12; dx < 0.95; dx += 0.13)
      s.line([at(dx, 1), at(dx, h + (0.5 - Math.abs(dx - 0.5)) * w * pitch * 0.9)], {
        width: 0.5,
        gaps: 0.3,
      });
  return { at, back, peak };
}

function windowPane(s, x, y, w, h) {
  s.solid(
    [
      [x, y],
      [x + w, y],
      [x + w, y - h],
      [x, y - h],
    ],
    { wash: 'tansy', strength: 0.75, width: 0.95, wobble: 0.3 }
  );
  s.line(
    [
      [x + w / 2, y],
      [x + w / 2, y - h],
    ],
    { width: 0.6, wobble: 0.2 }
  );
  s.line(
    [
      [x, y - h / 2],
      [x + w, y - h / 2],
    ],
    { width: 0.6, wobble: 0.2 }
  );
}

function door(s, x, y, w, h, wash = 'moss') {
  s.solid(
    [
      [x, y],
      [x, y - h * 0.75],
      [x + w * 0.25, y - h * 0.97],
      [x + w * 0.75, y - h * 0.97],
      [x + w, y - h * 0.75],
      [x + w, y],
    ],
    { wash, strength: 1.2, width: 1, wobble: 0.3 }
  );
  s.line(
    [
      [x + w * 0.4, y - 1],
      [x + w * 0.4, y - h * 0.9],
    ],
    { width: 0.5, wobble: 0.2 }
  );
  s.line(
    [
      [x + w * 0.78, y - h * 0.45],
      [x + w * 0.84, y - h * 0.44],
    ],
    { width: 1.4, wobble: 0 }
  );
}

function chimney(s, x, y, w, h, puffs = 5) {
  s.solid(
    [
      [x, y],
      [x, y - h],
      [x + w, y - h],
      [x + w, y],
    ],
    { wash: 'brick', width: 0.95, wobble: 0.35 }
  );
  s.solid(
    [
      [x - 1.5, y - h],
      [x - 1.5, y - h - 3],
      [x + w + 1.5, y - h - 3],
      [x + w + 1.5, y - h],
    ],
    { wash: 'stone', width: 0.9, wobble: 0.3 }
  );
  let [px, py] = [x + w / 2, y - h - 8];
  for (let i = 0; i < puffs; i++) {
    const r = 3 + i * 1.7;
    s.line(s.blob(px, py, r * 1.3, r, 12, 0.08).slice(1, 11), {
      width: 0.7,
      wobble: 0.4,
      gaps: 0.15,
    });
    px += r * 1.5;
    py -= r * 0.95;
  }
}

function fence(s, from, to, y) {
  const top = (x) => y - 11 + noise(x / 9, 3, s.seed) * 3;
  for (const up of [4, 8])
    s.line(
      [
        [from, y - up],
        [(from + to) / 2, y - up + 1],
        [to, y - up],
      ],
      { width: 0.75, wobble: 0.5 }
    );
  for (let x = from; x <= to; x += 8)
    s.solid(
      [
        [x, y],
        [x + 0.4, top(x)],
        [x + 1.8, top(x) - 2],
        [x + 3, top(x)],
        [x + 2.8, y],
      ],
      { wash: 'wood', strength: 0.7, width: 0.65, wobble: 0.3 }
    );
}

function hen(s, x, y, facing = 1, wash = 'ochre') {
  const p = (dx, dy) => [x + dx * facing, y + dy];
  s.line([p(-1, 0), p(-1, -4)], { width: 0.7, wobble: 0.1 });
  s.line([p(1.5, 0), p(1.5, -4)], { width: 0.7, wobble: 0.1 });
  s.solid(
    [
      p(-6, -11),
      p(-3, -8),
      p(2, -8.5),
      p(4, -13),
      p(6.4, -13),
      p(6.8, -10.6),
      p(5, -5),
      p(1, -3),
      p(-3.5, -4),
    ],
    { wash, strength: 1, width: 0.85, wobble: 0.3 }
  );
  s.solid([p(4, -13), p(4.4, -15), p(5.4, -14), p(6.4, -15), p(6.4, -13)], {
    wash: 'brick',
    strength: 1.5,
    width: 0.5,
    wobble: 0.1,
  });
  s.line([p(6.8, -11.6), p(8.4, -11), p(6.8, -10.8)], { width: 0.6, wobble: 0.1 });
  s.line([p(-2, -6), p(1, -5.2)], { width: 0.5, wobble: 0.2 });
}

/** One of the small folk: a pointed hat with someone under it. */
function smallFolk(s, x, y, { facing = 1, carries } = {}) {
  const p = (dx, dy) => [x + dx * facing, y + dy];
  s.line([p(-1.4, 0), p(-1, -3)], { width: 0.9, wobble: 0.1 });
  s.line([p(1.6, 0), p(1, -3)], { width: 0.9, wobble: 0.1 });
  s.solid([p(-2.6, -2.5), p(-1.8, -7), p(1.8, -7), p(2.6, -2.5)], {
    wash: 'blue',
    strength: 1.2,
    width: 0.75,
    wobble: 0.15,
  });
  s.solid(s.blob(x, y - 8, 2.1, 1.9, 9, 0.05), { wash: 'plaster', width: 0.65, wobble: 0.1 });
  s.solid([p(-2.9, -8.8), p(-1.5, -15), p(2.9, -8.8)], {
    wash: 'brick',
    strength: 1.5,
    width: 0.75,
    wobble: 0.15,
  });
  if (carries === 'spoon') {
    s.line([p(2, -5), p(9, -15)], { width: 1, wobble: 0.2 });
    s.solid(s.blob(x + 10.4 * facing, y - 17, 1.9, 2.6, 9, 0.05), {
      wash: 'shade',
      width: 0.7,
      wobble: 0.1,
    });
  }
  if (carries === 'letter') {
    s.solid([p(2, -4), p(2.4, -9.5), p(10, -9), p(9.6, -3.6)], {
      wash: 'plaster',
      width: 0.75,
      wobble: 0.2,
    });
    s.line([p(2.4, -9.5), p(6, -6), p(10, -9)], { width: 0.5, wobble: 0.15 });
  }
}

function cog(s, x, y, r, teeth, wash) {
  const rim = Array.from({ length: teeth * 4 }, (_, i) => {
    const a = (i / (teeth * 4)) * Math.PI * 2;
    const out = i % 4 < 2 ? r : r * 0.8;
    return [x + Math.cos(a) * out, y + Math.sin(a) * out];
  });
  s.solid(rim, { wash, width: 0.9, wobble: 0.25 });
  s.line(s.blob(x, y, r * 0.25, r * 0.25, 9, 0.03), { closed: true, width: 0.8, wobble: 0.1 });
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.4;
    s.line(
      [
        [x + Math.cos(a) * r * 0.28, y + Math.sin(a) * r * 0.28],
        [x + Math.cos(a) * r * 0.72, y + Math.sin(a) * r * 0.72],
      ],
      { width: 0.75, wobble: 0.2 }
    );
  }
}

function tower(s, { x, y, w, h, wash = 'stone', cap, crown = false, windows = [] }) {
  s.solid(
    [
      [x, y],
      [x + w * 0.04, y - h],
      [x + w * 0.96, y - h],
      [x + w, y],
    ],
    { wash, strength: 0.85, width: 1.15 }
  );
  s.wash(
    [
      [x + w * 0.6, y],
      [x + w * 0.6, y - h],
      [x + w * 0.96, y - h],
      [x + w, y],
    ],
    'shade',
    0.7
  );
  s.hatch(x + w * 0.66, y - h + 2, w * 0.3, h * 0.9, 2.6);
  for (let i = 0; i < (w * h) / 190; i++) {
    const [bx, by] = [x + s.between(0.08, 0.5) * w, y - s.between(0.05, 0.95) * h];
    s.line(
      [
        [bx, by],
        [bx + 4, by],
        [bx + 4, by + 2.4],
      ],
      { width: 0.5, wobble: 0.2 }
    );
  }
  if (crown) {
    const step = w / 5;
    const top = y - h;
    const teeth = [
      [x - 2, top + 2],
      [x - 2, top - 9],
    ];
    for (let i = 0; i < 5; i++) {
      const left = x - 2 + i * (step + 0.8);
      teeth.push(
        [left, top - 9],
        [left + step * 0.6, top - 9],
        [left + step * 0.6, top - 5],
        [left + step + 0.8, top - 5]
      );
    }
    teeth.push([x + w + 2, top - 5], [x + w + 2, top + 2]);
    s.solid(teeth, { wash, width: 1, wobble: 0.25 });
  }
  if (cap) {
    s.solid(
      [
        [x - w * 0.16, y - h + 2],
        [x + w * 0.46, y - h - cap],
        [x + w * 1.16, y - h + 2],
      ],
      { wash: 'rust', strength: 1.1, width: 1.15 }
    );
    s.hatch(x + w * 0.62, y - h - cap * 0.3, w * 0.3, cap * 0.28, 2.6);
  }
  for (const [dx, up] of windows) {
    const [wx, wy] = [x + dx * w, y - up * h];
    s.solid(
      [
        [wx, wy],
        [wx, wy - 7],
        [wx + 2.2, wy - 9.5],
        [wx + 4.4, wy - 7],
        [wx + 4.4, wy],
      ],
      { wash: 'tansy', strength: 1.1, width: 0.9, wobble: 0.15 }
    );
  }
}

function banner(s, x, y, tall = 16) {
  s.line(
    [
      [x, y],
      [x, y - tall],
    ],
    { width: 1, wobble: 0.2 }
  );
  s.solid(
    [
      [x, y - tall],
      [x + 9, y - tall + 1.5],
      [x + 17, y - tall - 0.5],
      [x + 13, y - tall + 4],
      [x + 17, y - tall + 7.5],
      [x + 8, y - tall + 8],
      [x, y - tall + 7],
    ],
    { wash: 'brick', strength: 1.4, width: 0.85, wobble: 0.3 }
  );
}

function pumpkin(s, x, y, r) {
  for (const dx of [-0.55, 0.55, 0])
    s.solid(s.blob(x + dx * r, y - r * 0.75, r * 0.6, r * 0.75, 12, 0.04), {
      wash: 'pumpkin',
      strength: 1.1,
      width: 0.75,
      wobble: 0.2,
    });
  s.line(
    [
      [x, y - r * 1.45],
      [x + 1.5, y - r * 1.45 - 3],
    ],
    { width: 1.3, wobble: 0.2 }
  );
}

const birds = (s, x, y) => {
  for (let i = 0; i < 5; i++) {
    const [bx, by] = [x + i * 11 + s.between(-3, 3), y + s.between(-6, 6)];
    s.line(
      [
        [bx - 3.5, by - 1.8],
        [bx, by],
        [bx + 3.5, by - 2.2],
      ],
      { width: 0.75, wobble: 0.3 }
    );
  }
};

/** Sky, two ridges and the ground every place stands on. */
function country(s, seed) {
  s.wash(s.blob(330, 60, 250, 42, 30, 0.15), 'sky', 0.7);
  s.wash(s.blob(180, 104, 110, 13, 20, 0.2), 'plaster', 0.6);
  hills(s, {
    from: 70,
    to: 590,
    foot: 146,
    height: 66,
    seed,
    wash: 'far',
    strength: 0.65,
    detail: 0.75,
  });
  hills(s, {
    from: 28,
    to: 612,
    foot: 178,
    height: 46,
    seed: seed + 9,
    wash: 'green',
    strength: 0.75,
    detail: 0.9,
  });
  s.wash(s.blob(320, 200, 285, 22, 30, 0.12), 'green', 0.85);
  s.wash(s.blob(370, 212, 190, 13, 24, 0.2), 'moss', 0.55);
}

// ===== The four places =====

const PLACES = {
  // Someone writes in a tower that has been added to more than once
  blog(s) {
    country(s, 21);
    birds(s, 178, 52);
    fir(s, 150, 186, 44);
    fir(s, 172, 192, 34);
    roundTree(s, 500, 192, 46);
    house(s, { x: 352, y: 196, w: 40, h: 26, roof: 'rust', pitch: 0.9 });
    windowPane(s, 366, 186, 11, 12);
    tower(s, { x: 296, y: 198, w: 42, h: 92, wash: 'plaster', windows: [[0.2, 0.62]] });
    // The study on top, wider than what carries it
    s.line(
      [
        [298, 116],
        [288, 106],
      ],
      { width: 1.6 }
    );
    s.line(
      [
        [336, 116],
        [350, 106],
      ],
      { width: 1.6 }
    );
    const study = house(s, {
      x: 284,
      y: 107,
      w: 46,
      h: 24,
      lean: 0.08,
      wall: 'wood',
      roof: 'brick',
      pitch: 1,
      planks: true,
    });
    windowPane(s, 299, 101, 15, 14);
    chimney(s, study.at(1.1, 0)[0], 72, 7, 16, 5);
    door(s, 306, 197, 14, 25);
    // Letters go up by basket, and drafts leave by the window
    s.line(
      [
        [282, 96],
        [262, 96],
      ],
      { width: 1.4 }
    );
    s.line(
      [
        [264, 96],
        [264, 158],
      ],
      { width: 0.6, wobble: 0.2 }
    );
    s.solid(
      [
        [257, 158],
        [259, 168],
        [270, 168],
        [272, 158],
      ],
      { wash: 'wood', width: 0.9, wobble: 0.3 }
    );
    s.solid(
      [
        [260, 158],
        [262, 152],
        [269, 154],
        [268, 158],
      ],
      { wash: 'plaster', width: 0.7, wobble: 0.2 }
    );
    for (const [x, y, tilt] of [
      [236, 92, 3],
      [216, 108, -3],
      [190, 100, 2],
      [226, 128, -2],
    ]) {
      s.solid(
        [
          [x, y],
          [x + 9, y + tilt],
          [x + 8, y + tilt + 7],
          [x - 1, y + 6],
        ],
        { wash: 'plaster', strength: 0.5, width: 0.8, wobble: 0.3 }
      );
      s.line(
        [
          [x + 1.5, y + 2.4],
          [x + 6.5, y + 2.4 + tilt * 0.6],
        ],
        { width: 0.5, wobble: 0.2 }
      );
    }
    smallFolk(s, 240, 204, { carries: 'letter' });
    fence(s, 402, 470, 205);
    hen(s, 446, 214, -1);
    meadow(s, 60, 590, 206);
  },

  // A workshop, its mill, and a machine nobody can explain
  projects(s) {
    country(s, 47);
    roundTree(s, 128, 190, 42);
    fir(s, 520, 188, 46);
    fir(s, 544, 194, 34);
    // The mill
    s.solid(
      [
        [214, 197],
        [224, 112],
        [252, 112],
        [264, 197],
      ],
      { wash: 'plaster', width: 1.2 }
    );
    s.wash(
      [
        [242, 197],
        [240, 112],
        [252, 112],
        [264, 197],
      ],
      'shade',
      0.7
    );
    s.hatch(243, 118, 11, 66, 2.6);
    s.solid(
      [
        [218, 114],
        [224, 98],
        [238, 92],
        [252, 98],
        [258, 114],
      ],
      { wash: 'rust', width: 1.15 }
    );
    windowPane(s, 229, 150, 10, 11);
    door(s, 230, 197, 14, 23, 'rust');
    for (let i = 0; i < 4; i++) {
      const a = i * (Math.PI / 2) + 0.42;
      const along = (r, side) => [
        238 + Math.cos(a) * r - Math.sin(a) * side,
        106 + Math.sin(a) * r + Math.cos(a) * side,
      ];
      s.solid([along(14, 1), along(58, 1), along(58, 12), along(14, 10)], {
        wash: 'plaster',
        strength: 0.45,
        width: 0.8,
        wobble: 0.4,
      });
      s.line([along(0, 0), along(60, 0)], { width: 1.5 });
      for (let r = 20; r < 58; r += 7)
        s.line([along(r, 1), along(r, 11)], { width: 0.5, wobble: 0.2 });
    }
    s.solid(s.blob(238, 106, 3.4, 3.4, 10, 0.05), { wash: 'wood', width: 1 });
    // The workshop
    house(s, {
      x: 330,
      y: 197,
      w: 58,
      h: 36,
      wall: 'wood',
      roof: 'moss',
      planks: true,
      pitch: 0.8,
    });
    door(s, 338, 197, 22, 30, 'brick');
    windowPane(s, 366, 186, 13, 13);
    s.solid(s.blob(359, 146, 5, 5, 12, 0.04), { wash: 'tansy', width: 0.9 });
    chimney(s, 404, 148, 8, 18, 4);
    // The machine: a belt from the mill, cogs, and a kettle
    s.line(
      [
        [258, 128],
        [294, 158],
      ],
      { width: 0.7, wobble: 0.3 }
    );
    s.line(
      [
        [262, 122],
        [300, 150],
      ],
      { width: 0.7, wobble: 0.3 }
    );
    s.line(
      [
        [286, 200],
        [297, 156],
        [310, 200],
      ],
      { width: 1.4 }
    );
    cog(s, 297, 156, 13, 9, 'ochre');
    cog(s, 314, 172, 8, 7, 'shade');
    s.line(
      [
        [452, 198],
        [462, 132],
        [472, 198],
      ],
      { width: 1.5 }
    );
    s.line(
      [
        [440, 136],
        [496, 128],
      ],
      { width: 1.7 }
    );
    s.line(
      [
        [494, 129],
        [494, 164],
      ],
      { width: 0.6, wobble: 0.2 }
    );
    s.solid(
      [
        [486, 164],
        [483, 176],
        [488, 182],
        [500, 182],
        [505, 176],
        [502, 164],
      ],
      { wash: 'blue', width: 1, wobble: 0.3 }
    );
    s.line(
      [
        [504, 170],
        [512, 164],
      ],
      { width: 1.5, wobble: 0.2 }
    );
    s.line(
      [
        [441, 136],
        [441, 152],
      ],
      { width: 0.6, wobble: 0.2 }
    );
    s.solid(
      [
        [434, 152],
        [434, 163],
        [448, 163],
        [448, 152],
      ],
      { wash: 'stone', width: 0.9, wobble: 0.3 }
    );
    smallFolk(s, 441, 152);
    smallFolk(s, 280, 206, { carries: 'spoon' });
    // A ladder on the roof, forgotten
    for (const dx of [0, 9])
      s.line(
        [
          [414 + dx, 200],
          [400 + dx, 150],
        ],
        { width: 1 }
      );
    for (let i = 1; i < 7; i++)
      s.line(
        [
          [414 - i * 2, 200 - i * 7],
          [423 - i * 2, 200 - i * 7],
        ],
        { width: 0.75, wobble: 0.2 }
      );
    meadow(s, 60, 590, 206);
  },

  // A farmhouse with its kitchen garden
  recipes(s) {
    country(s, 83);
    birds(s, 420, 48);
    roundTree(s, 176, 190, 62, 'green');
    for (const [x, y] of [
      [164, 144],
      [184, 136],
      [174, 158],
      [194, 152],
      [158, 156],
    ])
      s.solid(s.blob(x, y, 2.4, 2.4, 8, 0.05), {
        wash: 'brick',
        strength: 1.6,
        width: 0.6,
        wobble: 0.1,
      });
    fir(s, 486, 188, 40);
    house(s, { x: 352, y: 194, w: 36, h: 24, wall: 'wood', roof: 'moss', planks: true });
    const main = house(s, {
      x: 254,
      y: 198,
      w: 66,
      h: 40,
      wall: 'brick',
      roof: 'rust',
      pitch: 0.95,
      lean: -0.03,
    });
    chimney(s, main.at(0.95, 0)[0], 133, 10, 26, 6);
    windowPane(s, 262, 184, 14, 16);
    windowPane(s, 298, 184, 14, 16);
    windowPane(s, 279, 151, 13, 13);
    door(s, 280, 198, 15, 27);
    // A pie cools on the sill, and somebody has noticed
    s.solid(
      [
        [296, 187],
        [298, 190],
        [312, 190],
        [314, 187],
      ],
      { wash: 'ochre', strength: 1.4, width: 0.8, wobble: 0.2 }
    );
    smallFolk(s, 322, 206, { facing: -1, carries: 'spoon' });
    // The table outside
    s.solid(
      [
        [196, 188],
        [240, 188],
        [240, 191],
        [196, 191],
      ],
      { wash: 'wood', width: 1, wobble: 0.3 }
    );
    for (const x of [200, 236])
      s.line(
        [
          [x, 191],
          [x + (x < 210 ? -2 : 2), 206],
        ],
        { width: 1.3 }
      );
    s.solid(s.blob(208, 185, 7, 3.6, 12, 0.05), { wash: 'ochre', width: 0.8, wobble: 0.2 });
    s.solid(
      [
        [222, 188],
        [221, 179],
        [230, 179],
        [229, 188],
      ],
      { wash: 'blue', width: 0.8, wobble: 0.2 }
    );
    s.line(
      [
        [230, 181],
        [233, 183],
        [229.5, 186],
      ],
      { width: 0.8, wobble: 0.1 }
    );
    fence(s, 400, 496, 204);
    for (let i = 0; i < 6; i++) {
      const x = 404 + i * 15;
      s.solid(s.blob(x, 213, 5, 3.6, 10, 0.16), {
        wash: 'leaf',
        strength: 1.2,
        width: 0.7,
        wobble: 0.3,
      });
      s.line(
        [
          [x, 214],
          [x, 210],
        ],
        { width: 0.5, wobble: 0.2 }
      );
    }
    pumpkin(s, 372, 212, 9);
    pumpkin(s, 390, 217, 6);
    hen(s, 150, 212);
    hen(s, 128, 208, -1, 'plaster');
    hen(s, 350, 222, 1, 'rust');
    meadow(s, 56, 592, 208, { tansy: 0.08 });
  },

  // A castle that keeps an observatory where other castles keep a dungeon
  research(s) {
    country(s, 64);
    birds(s, 452, 60);
    fir(s, 128, 190, 38);
    fir(s, 148, 196, 30);
    roundTree(s, 530, 196, 40);
    // Its hill
    const rise = Array.from({ length: 40 }, (_, i) => {
      const t = i / 39;
      return [186 + t * 300, 200 - Math.sin(t * Math.PI) ** 0.7 * 36 + noise(i / 3, 2, 8) * 4];
    });
    s.solid([...rise, [486, 206], [186, 206]], { wash: 'green', strength: 1, outline: false });
    s.line(rise, { width: 1, gaps: 0.25 });
    for (let i = 0; i < 46; i++) {
      const x = s.between(360, 470);
      const y = 170 + (x - 360) * 0.2 + s.between(0, 14);
      s.line(
        [
          [x, y],
          [x + 4, y + 5],
        ],
        { width: 0.6, wobble: 0.3 }
      );
    }
    // Walls and towers, back to front
    tower(s, {
      x: 318,
      y: 168,
      w: 34,
      h: 82,
      cap: 34,
      windows: [
        [0.3, 0.75],
        [0.3, 0.42],
      ],
    });
    banner(s, 333.6, 53);
    tower(s, { x: 388, y: 170, w: 38, h: 56, crown: true, windows: [[0.25, 0.6]] });
    // The observatory's dome, and its telescope
    s.solid(
      [
        [388, 104],
        [390, 93],
        [397, 85],
        [407, 82],
        [417, 85],
        [424, 93],
        [426, 104],
      ],
      { wash: 'blue', width: 1.15 }
    );
    s.line(
      [
        [398, 86],
        [401, 103],
      ],
      { width: 0.6 }
    );
    s.solid(
      [
        [404, 92],
        [430, 72],
        [434, 77],
        [409, 98],
      ],
      { wash: 'ochre', width: 1, wobble: 0.3 }
    );
    s.solid(
      [
        [429, 70],
        [433, 67],
        [439, 75],
        [435, 78],
      ],
      { wash: 'ochre', strength: 1.3, width: 1, wobble: 0.2 }
    );
    s.solid(
      [
        [268, 172],
        [268, 138],
        [392, 138],
        [392, 172],
      ],
      { wash: 'stone', strength: 0.85, width: 1.1 }
    );
    for (let x = 268; x < 388; x += 12)
      s.solid(
        [
          [x, 139],
          [x, 132],
          [x + 7, 132],
          [x + 7, 139],
        ],
        { wash: 'stone', strength: 0.85, width: 0.9, wobble: 0.2 }
      );
    for (let i = 0; i < 30; i++) {
      const [bx, by] = [s.between(274, 382), s.between(142, 166)];
      s.line(
        [
          [bx, by],
          [bx + 5, by],
          [bx + 5, by + 2.6],
        ],
        { width: 0.5, wobble: 0.2 }
      );
    }
    tower(s, { x: 250, y: 178, w: 32, h: 58, crown: true, windows: [[0.3, 0.6]] });
    // The gate and the road out of it
    s.solid(
      [
        [322, 173],
        [322, 156],
        [326, 149],
        [333, 146],
        [340, 149],
        [344, 156],
        [344, 173],
      ],
      { wash: 'wood', strength: 1.5, width: 1.15 }
    );
    for (let x = 326; x < 343; x += 4)
      s.line(
        [
          [x, 172],
          [x, 151],
        ],
        { width: 0.7, wobble: 0.2 }
      );
    for (const y of [156, 163])
      s.line(
        [
          [323, y],
          [343, y],
        ],
        { width: 0.6, wobble: 0.2 }
      );
    s.wash(
      [
        [324, 174],
        [342, 174],
        [330, 188],
        [352, 200],
        [318, 214],
        [286, 214],
        [318, 198],
        [308, 186],
      ],
      'ochre',
      0.6
    );
    s.line(
      [
        [324, 174],
        [309, 186],
        [318, 198],
        [288, 213],
      ],
      { width: 0.7, gaps: 0.3 }
    );
    s.line(
      [
        [342, 174],
        [330, 187],
        [351, 200],
        [322, 214],
      ],
      { width: 0.7, gaps: 0.3 }
    );
    smallFolk(s, 300, 206, { carries: 'letter' });
    hen(s, 392, 212, -1);
    meadow(s, 60, 590, 208);
  },
};

// ===== From drawing to files =====

const svg = (body) =>
  Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${WIDTH} ${HEIGHT}">${body}</svg>`
  );
const grey = async (body) =>
  sharp(svg(`<rect width="100%" height="100%"/>${body}`))
    .extractChannel(0)
    .raw()
    .toBuffer();

async function penPixels(sheet) {
  const drawn = await sharp(
    svg(
      `<rect width="100%" height="100%" fill="#fff"/><g fill="none" stroke="#000" stroke-linecap="round">${sheet.pen.join('')}</g>`
    )
  )
    .extractChannel(0)
    .raw()
    .toBuffer();
  const pixels = Buffer.alloc(W * H * 4);
  for (let i = 0; i < W * H; i++) pixels[i * 4 + 3] = 255 - drawn[i];
  return pixels;
}

/**
 * Watercolour: every wash takes light away from the paper. Water carries pigment to the
 * edge of a wash and leaves it there as a dark rim, pigment settles in the hollows of the
 * paper, and the brush was wetter in some places than in others.
 */
async function washPixels(sheet) {
  const light = new Float32Array(W * H * 3);
  const tooth = new Float32Array(W * H);
  const wander = new Float32Array(W * H * 2);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      tooth[i] = 0.86 + noise(x / 2.2, y / 2.2, 31) * 0.28;
      wander[i * 2] = (noise(x / 16, y / 16, 32) - 0.5) * 7 + (noise(x / 5, y / 5, 33) - 0.5) * 2.5;
      wander[i * 2 + 1] =
        (noise(x / 16, y / 16, 34) - 0.5) * 7 + (noise(x / 5, y / 5, 35) - 0.5) * 2.5;
    }
  const masks = await Promise.all(
    sheet.washes.map(async ({ d }) => {
      const mask = await grey(`<path d="${d}" fill="#fff"/>`);
      const raw = { raw: { width: W, height: H, channels: 1 } };
      return [mask, await sharp(mask, raw).blur(5).extractChannel(0).raw().toBuffer()];
    })
  );
  sheet.washes.forEach(({ wash, strength, hides }, index) => {
    const [mask, soft] = masks[index];
    const pigment = absorbs(PIGMENT[wash]);
    // The colour never quite meets the pen line
    const slipX = Math.round((hash(index, 1, sheet.seed) - 0.5) * 5);
    const slipY = Math.round((hash(index, 2, sheet.seed) - 0.5) * 4);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        if (hides && mask[i]) for (let c = 0; c < 3; c++) light[i * 3 + c] *= 1 - mask[i] / 255;
        const fx = Math.min(W - 1, Math.max(0, Math.round(x + slipX + wander[i * 2])));
        const fy = Math.min(H - 1, Math.max(0, Math.round(y + slipY + wander[i * 2 + 1])));
        const from = fy * W + fx;
        const covered = mask[from] / 255;
        if (!covered) continue;
        const rim = Math.max(0, 1 - soft[from] / 255) * 1.1;
        const flow = 0.45 + noise(x / 70 + index * 7, y / 45, 36) * 0.85;
        const density = covered * strength * tooth[i] * (flow + rim);
        for (let c = 0; c < 3; c++) light[i * 3 + c] += pigment[c] * density;
      }
  });
  // The picture has no frame: it thins out towards the sides
  const pixels = Buffer.alloc(W * H * 4);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const colour = [0, 1, 2].map((c) => Math.exp(-light[i * 3 + c]));
      const alpha = 1 - Math.min(...colour);
      if (alpha < 0.012) continue;
      colour.forEach(
        (value, c) => (pixels[i * 4 + c] = Math.max(0, ((value - 1 + alpha) / alpha) * 255))
      );
      pixels[i * 4 + 3] = alpha * 255;
    }
  return pixels;
}

const save = (name, pixels, height, crop) =>
  sharp(pixels, { raw: { width: W, height, channels: 4 } })
    .extract(crop ?? { left: 0, top: 0, width: W, height })
    .webp({ quality: 50, alphaQuality: 45, effort: 6 })
    .toFile(join(TARGET, name));

mkdirSync(TARGET, { recursive: true });
await Promise.all(
  Object.entries(PLACES).map(async ([place, draw], index) => {
    const sheet = new Sheet(1700 + index);
    draw(sheet);
    const halves = await Promise.all([washPixels(sheet), penPixels(sheet)]);
    await save(`country-${place}.webp`, Buffer.concat(halves), H * 2);
    console.log(`Drew ${place}: ${sheet.pen.length} strokes, ${sheet.washes.length} washes`);
  })
);

// The wash at the back of every niche (src/components/Niche.astro), in the niche's own
// 200 x 240 units: one mask, which CSS fills with each niche's pigment.
const recess = new Sheet(1799);
const arch = [
  [38, 224],
  [37, 160],
  [39, 96],
  [46, 72],
  [66, 57],
  [100, 51],
  [134, 57],
  [154, 72],
  [162, 96],
  [163, 160],
  [162, 224],
];
recess.wash(arch, 'grey', 0.55);
recess.wash(recess.blob(112, 186, 44, 34, 18, 0.2), 'grey', 0.3);
await save('niche-wash.webp', await washPixels(recess), H, {
  left: 0,
  top: 0,
  width: 200 * SCALE,
  height: H,
});
