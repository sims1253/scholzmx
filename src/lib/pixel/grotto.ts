// The grotto in pixels: looking out of the cave at the lake, with a fire going and a cat
// asleep beside it. The sky follows the hour and the plants follow the season.
//
// What stands still is drawn once (once per strength of the firelight); every frame then
// adds what moves: clouds, the lake, the vines in the draught, the fire and the weather.
import { CAT_POSES, COATS } from './cats.ts';
import { PixelCanvas, hash, noise, shade } from './canvas.ts';

export const WIDTH = 320;
export const HEIGHT = 180;

export type Sky = 'dawn' | 'day' | 'dusk' | 'night';
export type Season = 'spring' | 'summer' | 'autumn' | 'winter';

export const skyAt = (hour: number): Sky =>
  hour >= 21 || hour < 5 ? 'night' : hour < 8 ? 'dawn' : hour < 17 ? 'day' : 'dusk';

interface Air {
  /** Top of the sky to the horizon */
  sky: readonly number[];
  /** Clouds: shadow, body, lit edge */
  cloud: readonly [number, number, number];
  /** Hills from far to near, each shadow then light */
  hills: readonly (readonly [number, number])[];
  /** Where the sun or moon stands, and its colours: rim and disc */
  lamp: { x: number; y: number; r: number; rim: number; disc: number };
  /** The rim of light the opening throws on the rock around it */
  rim: number;
  /** How far the leaves outside are pulled towards the colour of the air */
  tint: number;
  pull: number;
}

const AIR: Record<Sky, Air> = {
  dawn: {
    sky: [0x4a5a8c, 0x6f77a4, 0xa08bab, 0xd8a3a4, 0xf2bf9c, 0xfbe0b0],
    cloud: [0xb98da3, 0xe8b3a9, 0xfde0be],
    hills: [
      [0x9a88a8, 0xb79aac],
      [0x6b6f8f, 0x857f97],
      [0x3f5264, 0x566a70],
    ],
    lamp: { x: 206, y: 82, r: 9, rim: 0xfce8bd, disc: 0xfff8df },
    rim: 0.62,
    tint: 0x6d6a90,
    pull: 0.35,
  },
  day: {
    sky: [0x3f86b8, 0x5b9fc8, 0x7fb9d4, 0xa6d0dc, 0xcbe3df, 0xe9f0dc],
    cloud: [0xa9c6d2, 0xe6eee6, 0xffffff],
    hills: [
      [0x86aebb, 0x9cc0c2],
      [0x5c8d86, 0x78a68e],
      [0x35694f, 0x4f8658],
    ],
    lamp: { x: 214, y: 34, r: 8, rim: 0xfdf3c4, disc: 0xfffdf0 },
    rim: 0.75,
    tint: 0x7fb0b0,
    pull: 0.08,
  },
  dusk: {
    sky: [0x2e2a55, 0x53386c, 0x8b4673, 0xc75f66, 0xee8f57, 0xfcc968],
    cloud: [0x6d3a66, 0xb9526a, 0xf79a62],
    hills: [
      [0x7d4a72, 0x9c5a70],
      [0x51365f, 0x6b4264],
      [0x2c2b45, 0x40364f],
    ],
    lamp: { x: 150, y: 84, r: 11, rim: 0xfdb457, disc: 0xffe7a0 },
    rim: 0.6,
    tint: 0x4a2f55,
    pull: 0.5,
  },
  night: {
    sky: [0x0d1026, 0x121836, 0x1a2448, 0x24345a, 0x31486c, 0x43607c],
    cloud: [0x1a2442, 0x2a3a5c, 0x4c6684],
    hills: [
      [0x24385a, 0x2e4566],
      [0x182844, 0x20344f],
      [0x0f1a2e, 0x17263a],
    ],
    lamp: { x: 204, y: 34, r: 9, rim: 0xb9c6c9, disc: 0xf4f1dc },
    rim: 0.32,
    tint: 0x14223c,
    pull: 0.62,
  },
};

/** Leaves: shadow, body, light, and the flower or berry among them. */
const LEAVES: Record<Season, readonly [number, number, number, number]> = {
  spring: [0x4a6b35, 0x7d9c4a, 0xb9cf6d, 0xf3b4c4],
  summer: [0x24452c, 0x3f6b35, 0x74994a, 0xe2b32f],
  autumn: [0x6a2f22, 0xa9502a, 0xdf8f3b, 0xf2c14e],
  winter: [0x4a4540, 0x6d665c, 0xd9e3e6, 0xb53a38],
};

const STONE = [0x0d0b12, 0x18141d, 0x27212b, 0x3a323b, 0x53474c, 0x706060, 0x93807a];
const WARM = [0x120b10, 0x26131a, 0x452121, 0x6e3527, 0xa1562f, 0xd18841, 0xf0bb68];

const mix = (from: number, to: number, t: number): number => {
  const part = (shift: number) => {
    const a = (from >> shift) & 0xff;
    return Math.round(a + (((to >> shift) & 0xff) - a) * t) << shift;
  };
  return part(16) | part(8) | part(0);
};

const HORIZON = 104;
const SHORE = 134;
const FIRE = { x: 84, y: 157 };

/** Is this pixel outside, seen through the mouth of the cave? */
function outside(x: number, y: number): boolean {
  if (y > 146) return false;
  const angle = Math.atan2(y - 150, x - 172);
  const reach =
    1 + (noise(angle * 5 + 20, 3) - 0.5) * 0.2 + (noise(angle * 19 + 90, 7) - 0.5) * 0.07;
  const dx = (x - 172) / (112 * reach);
  const dy = (y - 150) / (132 * reach);
  const lip = 141 + noise(x / 9, 5) * 5;
  return dx * dx + dy * dy < 1 && y < lip;
}

/** Stones: the nearest and second-nearest centre of a jittered grid give facets and cracks. */
function stone(x: number, y: number, w: number, h: number) {
  const cx = Math.floor(x / w);
  const cy = Math.floor(y / h);
  let near = 9;
  let next = 9;
  let face = 0;
  let lean = 0;
  for (let gy = cy - 1; gy <= cy + 1; gy++)
    for (let gx = cx - 1; gx <= cx + 1; gx++) {
      const px = gx + 0.15 + hash(gx, gy, 11) * 0.7;
      const py = gy + 0.15 + hash(gx, gy, 12) * 0.7;
      const dx = x / w - px;
      const dy = y / h - py;
      const d = Math.hypot(dx, dy);
      if (d < near) {
        next = near;
        near = d;
        face = hash(gx, gy, 13);
        lean = -dy;
      } else if (d < next) next = d;
    }
  return { face, crack: next - near, lean };
}

// The castle on the far hill: d shade, l lit wall, r roof, w window
const CASTLE = [
  '             r                  ',
  '            rrr                 ',
  '            rrr                 ',
  '           rrrrr       l l l    ',
  '           rrrrr       lllld    ',
  '   l l l   lllld       llwld    ',
  '   lllld   llwld       lllld    ',
  '   lwlld   lllld  l l lllllld   ',
  '   lllld l lllld llllllllwlld   ',
  '   lllldlllllwlldlllldllllldd   ',
  '  llllllllllllllldlwldllllldd l ',
  '  llwlllllldddllllllldllwlldllld',
  ' llllllllldddddlllllldlllllldlld',
  ' llllllllldddddlllllldllllllddld',
];

// Two of the small folk who live in the grotto and borrow things
const LODGER = [' h  ', 'hhh ', 'sks ', 'ccc '];
const BORROWER = [
  ['    gg', ' h  g ', 'hhhg  ', 'sks   ', 'ccc   ', 'k k   '],
  ['    gg', ' h  g ', 'hhhg  ', 'sks   ', 'ccc   ', ' k    '],
];
const LODGER_COAT = { h: 0xb8433a, s: 0xe9b98f, k: 0x24130f, c: 0x4f7a5a, g: 0xb9c6c9 };

const LOGS = [
  '   aa      aa   ',
  '  abba    abba  ',
  '   abbaaaabba   ',
  '  aabbbccbbbaa  ',
  ' abbbbcddcbbbba ',
  'abbaaabccbaaabba',
  ' aa  aaaaaa  aa ',
];
const RING = [
  '  ee   ee    ee   ee  ',
  ' effe effee eefe effe ',
  'effffeffffeeffffeffffe',
  ' eeee eeee  eeee eeee ',
];

const BOOKS = [
  '  rrrrrrrrrrr ',
  ' rwwwwwwwwwwr ',
  '  rrrrrrrrrrrr',
  'gggggggggggg  ',
  'gwwwwwwwwwwg  ',
  'gggggggggggg  ',
  ' oooooooooooo ',
  ' owwwwwwwwwwo ',
  ' oooooooooooo ',
];
const MUG = [' ssss  ', 'swwwwss', 'stttts s'.slice(0, 7), 'sttttss', 'stttts ', ' ssss  '];
const STOOL = [
  'aaaaaaaaaaaaaaaaaaaaaaaa',
  'bbbbbbbbbbbbbbbbbbbbbbbb',
  ' ab  aaaaaaaaaaaaaa  ab ',
  ' ab                  ab ',
  ' ab                  ab ',
  ' ab                  ab ',
  'ab                    ab',
  'ab                    ab',
  'ab                    ab',
];

export interface Grotto {
  /** The scene at a moment, in milliseconds. The canvas is reused from frame to frame. */
  frame(time: number): PixelCanvas;
}

export function createGrotto(sky: Sky, season: Season, moon = 0.5): Grotto {
  const air = AIR[sky];
  const leaves = LEAVES[season];
  const out = new PixelCanvas(WIDTH, HEIGHT);
  const mouth = new Uint8Array(WIDTH * HEIGHT);
  for (let y = 0; y < HEIGHT; y++)
    for (let x = 0; x < WIDTH; x++) mouth[y * WIDTH + x] = outside(x, y) ? 1 : 0;
  const open = (x: number, y: number) =>
    x >= 0 &&
    y >= 0 &&
    x < WIDTH &&
    y < HEIGHT &&
    mouth[Math.round(y) * WIDTH + Math.round(x)] === 1;

  const airy = (colour: number) => mix(colour, air.tint, air.pull);

  // ===== What stands still outside =====
  const far = new PixelCanvas(WIDTH, HEIGHT);
  const skyColour = (x: number, y: number) => shade(air.sky, (y / HORIZON) ** 1.15, x, y);
  for (let y = 0; y <= HORIZON; y++) for (let x = 0; x < WIDTH; x++) far.set(x, y, skyColour(x, y));

  if (sky === 'night')
    for (let i = 0; i < 90; i++) {
      const x = hash(i, 1) * WIDTH;
      const y = hash(i, 2) ** 1.4 * 84;
      far.set(x, y, hash(i, 3) > 0.75 ? 0xf4f1dc : 0x7d93ad);
    }

  const { lamp } = air;
  const moonlit = (dx: number, dy: number) => {
    if (sky !== 'night') return true;
    // The lit limb, and the terminator bulging to one side or the other
    const edge = Math.cos(moon * 2 * Math.PI) * Math.sqrt(Math.max(0, lamp.r ** 2 - dy * dy));
    return moon < 0.5 ? dx > edge : dx < -edge;
  };
  for (let dy = -lamp.r - 5; dy <= lamp.r + 5; dy++)
    for (let dx = -lamp.r - 5; dx <= lamp.r + 5; dx++) {
      const d = Math.hypot(dx, dy);
      if (d <= lamp.r) {
        const crater = sky === 'night' && noise(dx / 3 + 40, dy / 3 + 40, 4) > 0.62;
        if (moonlit(dx, dy))
          far.set(lamp.x + dx, lamp.y + dy, crater || d > lamp.r - 1 ? lamp.rim : lamp.disc);
        else far.set(lamp.x + dx, lamp.y + dy, 0x1f2c4e);
      } else if (d < lamp.r + 5 && (dx + dy) % 2 === 0 && d < lamp.r + 1 + hash(dx, dy) * 5)
        far.set(lamp.x + dx, lamp.y + dy, mix(skyColour(lamp.x + dx, lamp.y + dy), lamp.rim, 0.5));
    }

  const ridges = [
    { base: 78, high: 26, wide: 46, seed: 1 },
    { base: 92, high: 17, wide: 30, seed: 2 },
  ];
  const ridge = (x: number, { base, high, wide, seed }: (typeof ridges)[number]) =>
    base - (noise(x / wide, 0, seed) * 0.75 + noise(x / (wide / 4), 0, seed + 5) * 0.25) * high;
  const land = new PixelCanvas(WIDTH, HEIGHT); // Drawn over the clouds, so on its own sheet
  ridges.forEach((outline, i) => {
    const [dark, light] = air.hills[i] ?? [0, 0];
    for (let x = 0; x < WIDTH; x++) {
      const top = Math.round(ridge(x, outline));
      const rising = ridge(x + 2, outline) < ridge(x - 2, outline);
      const towardsLamp = lamp.x > x === rising;
      for (let y = top; y <= HORIZON; y++) {
        const depth = (y - top) / 16;
        const snow = season === 'winter' && depth < 0.45 - i * 0.12 + noise(x / 4, y / 4, 8) * 0.35;
        const lit = (towardsLamp ? 0.95 : 0.35) - depth * 0.8 + noise(x / 5, y / 3, i + 20) * 0.5;
        const ramp = snow
          ? [mix(light, 0xe8f0f4, 0.45), mix(light, 0xffffff, sky === 'night' ? 0.4 : 0.8)]
          : [dark, light];
        land.set(x, y, shade(ramp, lit, x, y));
      }
    }
  });

  // The castle stands on the nearer ridge, its lit side towards the sun or moon
  const castle = { x: 127, y: 66 };
  const [, wall] = air.hills[1] ?? [0, 0];
  const candle = sky === 'night' || sky === 'dusk';
  land.sprite(
    CASTLE,
    {
      d: mix(wall, 0x1a1420, 0.35),
      l: mix(wall, lamp.rim, sky === 'night' ? 0.22 : 0.45),
      r: mix(wall, season === 'winter' ? 0xffffff : 0x9a3b34, 0.6),
      w: candle ? 0xffc860 : mix(wall, 0x1a1420, 0.6),
    },
    castle.x,
    castle.y
  );
  const drawBanner = (time: number) => {
    for (let dx = 0; dx < 6; dx++) {
      const y = castle.y - 3 + Math.round(Math.sin(time / 260 - dx * 0.9) * (dx / 6));
      const red = mix(0xc23b34, air.tint, air.pull * 0.6);
      out.rect(castle.x + 14 + dx, y, 1, dx > 3 ? 1 : 2, red);
    }
    out.rect(castle.x + 13, castle.y - 4, 1, 4, mix(wall, 0x1a1420, 0.5));
  };

  // Trees on the far shore: round heads in the season's leaves, and firs between them
  const [nearDark, nearLight] = air.hills[2] ?? [0, 0];
  const heads =
    season === 'summer'
      ? [nearDark, nearLight]
      : [airy(leaves[0]), airy(leaves[1]), airy(season === 'spring' ? leaves[3] : leaves[2])];
  for (let i = 0; i < 64; i++) {
    const x = i * 5.2 - 4 + hash(i, 31) * 5;
    const tall = 7 + hash(i, 32) * 9;
    const foot = HORIZON + 1;
    if (hash(i, 33) < 0.42) {
      // A fir: tiers that widen downwards
      for (let h = 0; h < tall + 4; h++) {
        const half = Math.floor(((h % 4) + 1 + h * 0.55) / 2.2);
        for (let dx = -half; dx <= half; dx++) {
          const white =
            season === 'winter' && (h % 4 === 3 ? dx < -half / 3 : h % 4 === 0 && h < 6);
          land.set(
            x + dx,
            foot - tall - 4 + h,
            white ? airy(0xe4edf0) : dx < 0 === lamp.x < x ? nearLight : nearDark
          );
        }
      }
    } else if (season === 'winter') {
      // Bare branches
      for (let h = 0; h < tall; h++) {
        land.set(x, foot - h, nearDark);
        if (h > 3 && h % 2 === 0) {
          const arm = Math.ceil((tall - h) / 3);
          for (let d = 1; d <= arm; d++) {
            land.set(x - d, foot - h - d, nearDark);
            land.set(x + d, foot - h - d + 1, nearDark);
          }
        }
      }
    } else {
      const r = 3 + hash(i, 34) * 3.5;
      const cy = foot - tall * 0.65;
      land.rect(x, cy, 1, foot - cy, nearDark);
      for (let dy = -r; dy <= r; dy++)
        for (let dx = -r - 1; dx <= r + 1; dx++) {
          const d = (dx / (r + 1)) ** 2 + (dy / r) ** 2 + (hash(x + dx, dy, 35) - 0.5) * 0.35;
          if (d > 1) continue;
          const lit = 0.55 - dy / r / 2 + ((lamp.x > x ? 1 : -1) * dx) / r / 4;
          land.set(x + dx, cy + dy, shade(heads, lit, Math.round(x + dx), Math.round(cy + dy)));
        }
    }
  }
  const landAt = (x: number, y: number) => land.pixels[y * WIDTH + x] ?? 0;

  // ===== The cave: every pixel of rock is lit by the opening and by the fire =====
  // How far each pixel of rock is from the opening: rings, spreading out from it
  const near = new Uint8Array(WIDTH * HEIGHT).fill(99);
  for (let i = 0; i < mouth.length; i++) if (mouth[i]) near[i] = 0;
  for (let ring = 1; ring <= 14; ring++)
    for (let y = 0; y < HEIGHT; y++)
      for (let x = 0; x < WIDTH; x++) {
        const at = y * WIDTH + x;
        if (near[at] !== 99) continue;
        const beside = [
          x > 0 ? near[at - 1] : 99,
          x < WIDTH - 1 ? near[at + 1] : 99,
          near[at - WIDTH],
          near[at + WIDTH],
        ];
        // Every other ring grows across corners too, which rounds it off
        if (ring % 2 === 0)
          beside.push(
            near[at - WIDTH - 1],
            near[at - WIDTH + 1],
            near[at + WIDTH - 1],
            near[at + WIDTH + 1]
          );
        if (beside.includes(ring - 1)) near[at] = ring;
      }
  const STRENGTHS = [0.78, 0.88, 0.98];
  const caves = STRENGTHS.map(() => new PixelCanvas(WIDTH, HEIGHT));
  for (let y = 0; y < HEIGHT; y++)
    for (let x = 0; x < WIDTH; x++) {
      if (open(x, y)) continue;
      const floor = y > 143 + noise(x / 14, 2, 9) * 6;
      const { face, crack, lean } = floor ? stone(x, y, 26, 8) : stone(x, y, 19, 14);
      const reach = Math.hypot((x - FIRE.x) / 1.35, (y - FIRE.y) * (floor ? 1.9 : 1));
      // Firelight comes from below, so it catches the undersides of the wall's stones and
      // the tops of the floor's.
      const facing = floor ? 0.75 + lean * 0.5 : 0.8 - lean * 0.9;
      const ring = near[y * WIDTH + x] ?? 99;
      const day = ring < 99 ? air.rim * (1 - ring / 15) * (0.75 + lean * 0.7) : 0;
      const groove = crack < 0.07 ? 0.2 : crack < 0.12 ? 0.08 : 0;
      const cool = 0.1 + face * 0.13 + (floor ? 0.05 : 0) + lean * 0.12 + day - groove;
      STRENGTHS.forEach((strength, i) => {
        const fire =
          (strength * facing * 1.15) / (1 + (reach / 42) ** 2) + (face - 0.5) * 0.1 - groove;
        const lit = fire > cool * 0.8 && fire > 0.14;
        caves[i]?.set(x, y, lit ? shade(WARM, fire, x, y) : shade(STONE, cool, x, y));
      });
    }

  // Vines over the mouth of the cave: where each hangs, how long it is, how it sways
  const vines = Array.from({ length: 17 }, (_, i) => {
    const x = 66 + i * 13 + Math.round(hash(i, 41) * 8);
    let top = 0;
    while (top < 140 && !open(x, top)) top++;
    const edge = Math.abs(x - 172) / 106;
    return { x, top: top - 3, length: 12 + hash(i, 42) * 26 + edge * 22, swing: hash(i, 43) * 6 };
  }).filter((vine) => vine.top < 120);

  const drawVines = (time: number) => {
    const bare = season === 'winter';
    for (const { x, top, length, swing } of vines) {
      for (let d = 0; d < length; d++) {
        const sway = Math.sin(time / 1700 + swing + d / 16) * (d / length) * 2.6;
        const vx = Math.round(x + sway);
        const y = top + d;
        out.set(vx, y, mix(leaves[0], 0x120e14, 0.45));
        if (d < 2) continue;
        const roll = hash(x, d, 44);
        const side = d % 4 < 2 ? -1 : 1;
        if (bare) {
          if (roll < 0.2) out.set(vx + side, y, leaves[1]);
          if (roll > 0.93) out.set(vx + side, y, leaves[3]);
          // Snow lies on the vines' upper turns, and icicles hang from their ends
          if (d > length - 5) out.set(vx, y, 0xcfe0ea);
        } else if (d % 3 === 0 && (season !== 'autumn' || roll < 0.75)) {
          const body = roll < 0.45 ? leaves[0] : leaves[1];
          out.rect(vx + (side < 0 ? -3 : 1), y, 3, 2, body);
          out.set(vx + side * 2, y - 1, leaves[2]);
          out.set(vx + side * 3, y, leaves[2]);
          out.set(vx + side * 2, y + 2, leaves[0]);
          if (roll > (season === 'spring' ? 0.6 : 0.86)) {
            out.set(vx + side * 2, y, leaves[3]);
            out.set(vx + side * 3, y + 1, leaves[3]);
          }
        }
      }
    }
  };

  const drawClouds = (time: number) => {
    const [dark, body, light] = air.cloud;
    for (let i = 0; i < 4; i++) {
      const span = WIDTH + 90;
      const cx =
        (((i * 0.27 + hash(i, 51) * 0.15 + 0.2) * span + (time / 1000) * (0.8 + hash(i, 52))) %
          span) -
        45;
      const cy = 16 + i * 13 + hash(i, 53) * 7;
      const w = 19 + hash(i, 54) * 14;
      for (let dy = -7; dy <= 3; dy++)
        for (let dx = -w; dx <= w; dx++) {
          // Three round heaps on a flat foot
          const heap = Math.max(
            1 - ((dx + w * 0.4) / (w * 0.5)) ** 2 - (dy / 4.5) ** 2,
            1 - ((dx - w * 0.1) / (w * 0.45)) ** 2 - ((dy + 1) / 6.5) ** 2,
            1 - ((dx - w * 0.55) / (w * 0.4)) ** 2 - (dy / 3.5) ** 2
          );
          const x = Math.round(cx + dx);
          const y = Math.round(cy + dy);
          if (heap <= 0 || dy > 1 + hash(Math.floor(dx / 3), i, 55) || !open(x, y)) continue;
          out.set(x, y, shade([dark, body, light], 0.55 - dy / 9 + heap * 0.12, x, y));
        }
    }
  };

  const drawLake = (time: number) => {
    const beat = Math.floor(time / 260);
    for (let y = HORIZON + 1; y < SHORE + 12; y++) {
      const down = y - HORIZON;
      const drift = Math.round(Math.sin(time / 900 + down * 0.9) * (0.4 + down / 14));
      for (let x = 0; x < WIDTH; x++) {
        if (!open(x, y)) continue;
        // The far shore stands on its head in the water, broken up by the ripples
        const mirror = Math.round(HORIZON - down * 1.6);
        const from = Math.max(0, Math.min(WIDTH - 1, x + drift));
        const seen = mirror > 0 ? landAt(from, mirror) : 0;
        const reflected = seen
          ? ((seen & 0xff) << 16) | (seen & 0xff00) | ((seen >>> 16) & 0xff)
          : skyColour(x, Math.max(0, HORIZON - down * 2.6));
        let colour = mix(reflected, air.sky[1] ?? 0, 0.25 + down / 90);
        const streak = noise(x / (7 + down / 3) + beat * 0.13, y * 0.9 + 3, 61);
        if (streak > 0.72) colour = mix(colour, air.sky[5] ?? 0, 0.35);
        // The path of light under the sun or moon
        const spread = 2 + down * 0.32;
        if (
          Math.abs(x - lamp.x - drift) < spread * (0.4 + hash(y, beat, 62)) &&
          hash(x >> 1, y + beat, 63) > 0.42
        )
          colour = lamp.rim;
        out.set(x, y, colour);
      }
    }
    // The near shore, with grass and tansy
    const grass =
      season === 'winter'
        ? [0x8fa3b0, 0xc9d8de, 0xf2f7f8]
        : [mix(nearDark, 0x0e1410, 0.35), airy(leaves[0]), airy(leaves[1])];
    for (let x = 0; x < WIDTH; x++) {
      const top = Math.round(SHORE + noise(x / 11, 1, 64) * 5 - Math.abs(x - 172) / 22);
      const blade = hash(x, 65) > 0.45 ? 1 + Math.round(hash(x, 66) * 4) : 0;
      const lean = Math.round(Math.sin(time / 1300 + x / 9) * 0.6);
      for (let y = top; y < 150; y++)
        if (open(x, y))
          out.set(
            x,
            y,
            shade(season === 'winter' ? grass.map(airy) : grass, 0.75 - (y - top) / 14, x, y)
          );
      if (season === 'winter') continue;
      for (let b = 1; b <= blade; b++) {
        const bx = x + (b > 2 ? lean : 0);
        if (open(bx, top - b))
          out.set(bx, top - b, b === blade ? (grass[2] ?? 0) : (grass[1] ?? 0));
      }
      if (blade > 3 && hash(x, 67) > 0.35 && open(x + lean, top - blade - 2)) {
        out.rect(x + lean - 1, top - blade - 1, 3, 1, mix(leaves[3], 0x5a3a10, 0.25));
        out.rect(x + lean - 1, top - blade - 2, 2, 1, airy(leaves[3]));
      }
    }
  };

  // The fire: heat rises from the logs and cools on its way, cell by cell
  const FW = 18;
  const FH = 26;
  const heat = new Float32Array(FW * (FH + 1));
  let burnt = -1;
  const burn = (tick: number) => {
    for (let x = 0; x < FW; x++) {
      const middle = 1 - Math.abs(x - FW / 2 + 0.5) / (FW / 2);
      heat[FH * FW + x] =
        middle > 0.18 ? 0.75 + middle * 0.4 * hash(x, tick, 71) + middle * 0.2 : 0;
    }
    for (let y = 0; y < FH; y++)
      for (let x = 0; x < FW; x++) {
        // Each cell is fed by the three below it, all leaning together with the draught
        const lean = Math.round((noise(tick / 5, y / 7, 72) - 0.5) * 2.4);
        const from = (d: number) =>
          heat[(y + 1) * FW + Math.max(0, Math.min(FW - 1, x + lean + d))] ?? 0;
        const edge = Math.abs(x - FW / 2 + 0.5) / FW;
        const fed = from(-1) * 0.2 + from(0) * 0.6 + from(1) * 0.2;
        const lick = noise(x / 2.5, y / 5 + tick * 0.9, 73);
        heat[y * FW + x] = Math.max(0, fed - lick * (0.05 + edge * 0.09));
      }
  };
  const EMBER = [0x7a1f1c, 0xb8321f, 0xe2571f, 0xf58a2c, 0xfcc04a, 0xfff0a8];
  const drawFire = (time: number) => {
    const tick = Math.floor(time / 90);
    // Catch up a few steps at most, so the first frame already burns
    for (let step = Math.max(burnt + 1, tick - 30); step <= tick; step++) burn(step);
    burnt = tick;
    out.sprite(RING, { e: 0x2a1a1e, f: 0x6e4636 }, FIRE.x - 11, FIRE.y + 2);
    out.sprite(
      LOGS,
      { a: 0x26120f, b: 0x5a2e1c, c: 0xd1531f, d: 0xffb347 },
      FIRE.x - 8,
      FIRE.y - 3
    );
    for (let y = 0; y < FH; y++)
      for (let x = 0; x < FW; x++) {
        const h = heat[y * FW + x] ?? 0;
        if (h > 0.2)
          out.set(
            FIRE.x - FW / 2 + x,
            FIRE.y - FH + 1 + y,
            EMBER[Math.min(5, Math.floor((h - 0.2) * 7))] ?? 0
          );
      }
    for (let i = 0; i < 5; i++) {
      const life = (time / 2600 + hash(i, 74)) % 1;
      const x = FIRE.x + (hash(i, 75) - 0.5) * 12 + Math.sin(time / 300 + i * 2) * 3 * life;
      if (life > 0.25) out.set(x, FIRE.y - 14 - life * 52, life < 0.6 ? 0xfcc04a : 0xb8321f);
    }
  };

  const drawInside = (time: number) => {
    out.rect(106, 172, 19, 1, 0x1c0f12);
    const [resting, breathing] = CAT_POSES.sleep;
    out.sprite((Math.sin(time / 1100) > 0.2 ? breathing : resting) ?? [], COATS.ginger, 104, 156);
    // Someone looks out from behind the books now and then, and someone else makes off
    // with a spoon along the foot of the wall.
    const peek = time % 23_000;
    if (peek > 9000 && peek < 14_000) {
      const up = Math.min(4, Math.floor(Math.min(peek - 9000, 14_000 - peek) / 110));
      out.sprite(LODGER.slice(0, up), LODGER_COAT, 229, 146 - up);
    }
    const run = (time % 41_000) - 22_000;
    if (run > 0 && run < 9000) {
      const step = BORROWER[Math.floor(run / 110) % 2] ?? [];
      out.sprite(step, LODGER_COAT, 200 + run / 70, 165);
    }
    const wood = { a: 0x8a5230, b: 0x4a281c };
    out.sprite(STOOL, wood, 222, 155);
    out.sprite(BOOKS, { r: 0x8c3540, g: 0x3c6350, o: 0xb0792c, w: 0xe9d9b0 }, 224, 146);
    out.sprite(MUG, { s: 0xa9b4ad, w: 0x4a2a1c, t: 0x7f8c88 }, 239, 149);
    for (let i = 0; i < 3; i++) {
      const life = (time / 3400 + i / 3) % 1;
      if (life < 0.8)
        out.set(241 + Math.sin(life * 9 + i) * 1.4, 147 - life * 11, mix(0xb8aaa4, 0x3a323b, life));
    }
  };

  const drawWeather = (time: number) => {
    if (season === 'summer') {
      if (sky !== 'night' && sky !== 'dusk') return;
      for (let i = 0; i < 9; i++) {
        const x = 90 + hash(i, 81) * 165 + Math.sin(time / 2300 + i * 1.7) * 9;
        const y = 104 + hash(i, 82) * 32 + Math.cos(time / 1900 + i * 2.3) * 5;
        if (Math.sin(time / 800 + i * 2.1) > 0.1 && open(x, y)) {
          out.set(x, y, 0xf2f29a);
          for (const [dx, dy] of [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
          ] as const)
            if (open(x + dx, y + dy)) out.set(x + dx, y + dy, 0x7f8f3a);
        }
      }
      return;
    }
    const count = season === 'winter' ? 90 : 16;
    for (let i = 0; i < count; i++) {
      const fall =
        (time / (season === 'winter' ? 9000 : 11000) / (0.6 + hash(i, 83) * 0.8) + hash(i, 84)) % 1;
      const x = 40 + hash(i, 85) * 260 + Math.sin(time / 1200 + i) * (season === 'winter' ? 3 : 8);
      const y = fall * 146;
      if (!open(x, y)) continue;
      const colour =
        season === 'winter'
          ? 0xf2f7f8
          : hash(i, 86) > 0.5
            ? leaves[2]
            : season === 'spring'
              ? leaves[3]
              : leaves[1];
      out.set(x, y, colour);
      if (hash(i, 87) > (season === 'winter' ? 0.8 : 0.3) && open(x + 1, y))
        out.set(x + 1, y, colour);
    }
  };

  return {
    frame(time) {
      const flicker = hash(Math.floor(time / 130), 91);
      out.copy(far);
      drawClouds(time);
      for (let i = 0; i < land.pixels.length; i++) {
        const pixel = land.pixels[i];
        if (pixel) out.pixels[i] = pixel;
      }
      drawBanner(time);
      drawLake(time);
      drawWeather(time);
      const cave = caves[flicker < 0.25 ? 0 : flicker < 0.75 ? 1 : 2] ?? out;
      for (let i = 0; i < cave.pixels.length; i++) {
        const pixel = cave.pixels[i];
        if (pixel) out.pixels[i] = pixel;
      }
      drawVines(time);
      drawInside(time);
      drawFire(time);
      return out;
    },
  };
}
