// Draws the grape and kiwi vine canopy whose shadows fall across the top of every page.
//
//   node scripts/draw-canopy.mjs
//
// The canopy is drawn as three parallax depth planes (far, mid and near) so the foliage
// drifts organically in a breeze while keeping the compositor layer count to three. The
// three planes are packed into one SVG, public/grotto/canopy.svg, which is a mask: only
// its alpha matters, CSS supplies the colour. Where each plane hangs, where it is hinged
// and where it sits in the packed file goes to src/data/canopy.json.
//
// The vine is drawn once for each season (canopy.svg is summer's). A season only decides
// what hangs at each leaf's place, so all four sheets have the same layout and share
// src/data/canopy.json, and a page downloads just the one in season.
//
// The drawing is seeded, so rerunning it reproduces the committed files.
import { writeFileSync, mkdirSync } from 'node:fs';
import { format, resolveConfig } from 'prettier';

// The stage the pieces hang on. It is much wider than a screen, so that wide screens
// still have leaves at their edges; x = 800 is the middle of the page.
const STAGE = { x: -400, y: 0, w: 2400, h: 900 };

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Coordinates are written as coarsely as the layer's blur hides: whole units far from
// the page, tenths close to it.
let grain = 10;
const f = (n) => Math.round(n * grain) / grain;

// One pointed lobe from the leaf base, pointing up before rotation.
function lobe(length, width) {
  return `M0,0 C${f(width)},${f(-length * 0.3)} ${f(width * 0.55)},${f(-length * 0.85)} 0,${f(-length)} C${f(-width * 0.55)},${f(-length * 0.85)} ${f(-width)},${f(-length * 0.3)} 0,0Z`;
}

// Grape leaf: five overlapping lobes read as a palmate silhouette once blurred.
function grapeLeaf(size) {
  const lobes = [
    [0, 1, 0.42],
    [-42, 0.86, 0.36],
    [42, 0.86, 0.36],
    [-88, 0.58, 0.3],
    [88, 0.58, 0.3],
  ];
  return lobes
    .map(([angle, l, w]) => `<path transform="rotate(${angle})" d="${lobe(size * l, size * w)}"/>`)
    .join('');
}

// Kiwi leaf: broad and heart-shaped with a notch at the stalk.
function kiwiLeaf(size) {
  const r = size * 0.5;
  return `<path d="M0,0 C${f(r * 0.9)},${f(r * 0.25)} ${f(r * 1.25)},${f(-r * 0.9)} ${f(r * 0.45)},${f(-r * 1.55)} C${f(r * 0.2)},${f(-r * 1.75)} 0,${f(-r * 1.6)} 0,${f(-r * 1.5)} C0,${f(-r * 1.6)} ${f(-r * 0.2)},${f(-r * 1.75)} ${f(-r * 0.45)},${f(-r * 1.55)} C${f(-r * 1.25)},${f(-r * 0.9)} ${f(-r * 0.9)},${f(r * 0.25)} 0,0Z"/>`;
}

// The low canopy hangs close to the page, so its shadows show the real outlines: a
// grape leaf's five toothed lobes and deep stalk notch, a kiwi leaf's broad heart with
// a short point. Both are traced around the stalk, where the veins meet.
function outline(radius, size, points) {
  let d = '';
  for (let i = 0; i < points; i++) {
    const a = -Math.PI + (i / points) * Math.PI * 2;
    const r = radius(a) * size;
    d += `${i ? 'L' : 'M'}${f(Math.sin(a) * r)},${f(-Math.cos(a) * r)}`;
  }
  return `<path d="${d}Z"/>`;
}

const notch = (a, width) => 1 - Math.exp(-(((Math.PI - Math.abs(a)) / width) ** 2));
const teeth = (a, count, depth) => 1 - depth * Math.abs(((a / (Math.PI * 2)) * count) % 1);

function grapeOutline(rand) {
  const lobes = [
    [0, 0.36],
    [1.05, 0.3],
    [-1.05, 0.3],
    [2.1, 0.2],
    [-2.1, 0.2],
  ].map(([at, reach]) => [at + (rand() - 0.5) * 0.16, reach * (0.85 + rand() * 0.3)]);
  return (a) => {
    // A broad palm with five pointed lobes standing out of it.
    const lobe = Math.max(
      ...lobes.map(([at, reach]) => {
        const d = Math.abs(a - at);
        return reach * Math.exp(-((d / 0.38) ** 2)) + 0.04 * Math.exp(-((d / 0.07) ** 2));
      })
    );
    return (0.33 + lobe) * notch(a, 0.3) * teeth(a, 56, 0.07);
  };
}

// Kiwi leaves are cordate: the stalk meets them in the notch, not the middle.
function kiwiOutline(rand) {
  const fullness = 0.5 + rand() * 0.12;
  return (a) => {
    const heart = 0.6 * ((1 + Math.cos(a)) / 2) ** fullness;
    const tip = 0.07 * Math.exp(-((a / 0.1) ** 2));
    return (heart + tip) * teeth(a, 90, 0.02);
  };
}

// A tendril reaches out from the vine and ends in a tight curl.
function curl(x, y, rand) {
  const dir = rand() < 0.5 ? -1 : 1;
  const reach = 50 + rand() * 60;
  const ex = x + dir * reach * 0.6;
  const ey = y + reach;
  let d = `M${f(x)},${f(y)} Q${f(x + dir * reach * 0.9)},${f(y + reach * 0.3)} ${f(ex)},${f(ey)}`;
  const turns = 1.4 + rand() * 0.8;
  const radius = 7 + rand() * 6;
  for (let i = 1; i <= 30; i++) {
    const t = i / 30;
    const a = dir * t * turns * Math.PI * 2;
    const r = radius * (1 - t * 0.8);
    d += ` L${f(ex - dir * radius + dir * Math.cos(a) * r)},${f(ey + Math.sin(Math.abs(a)) * r)}`;
  }
  return `<path d="${d}" fill="none" stroke="#000" stroke-width="2" stroke-linecap="round"/>`;
}

function tendril(x, y, rand) {
  const turns = 2 + rand() * 1.5;
  const radius = 10 + rand() * 12;
  const dir = rand() < 0.5 ? -1 : 1;
  const steps = 40;
  let d = `M${f(x)},${f(y)}`;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const a = dir * t * turns * Math.PI * 2;
    const r = radius * (1 - t * 0.85);
    const reach = t * radius * 2.6;
    d += ` L${f(x + Math.sin(a) * r + dir * reach * 0.4)},${f(y + reach - Math.cos(a) * r + r)}`;
  }
  return `<path d="${d}" fill="none" stroke="#000" stroke-width="1.6" stroke-linecap="round"/>`;
}

// The box a piece needs, grown point by point as the piece is drawn.
function box() {
  const b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  b.add = (x, y, r = 0) => {
    b.x0 = Math.min(b.x0, x - r);
    b.y0 = Math.min(b.y0, y - r);
    b.x1 = Math.max(b.x1, x + r);
    b.y1 = Math.max(b.y1, y + r);
  };
  return b;
}

// Five round petals with light between them: a vine in blossom.
function blossom(x, y, size) {
  const petal = `<ellipse cx="0" cy="${f(-size * 0.55)}" rx="${f(size * 0.3)}" ry="${f(size * 0.42)}"/>`;
  const petals = [0, 72, 144, 216, 288].map((a) =>
    petal.replace('/>', ` transform="rotate(${a})"/>`)
  );
  return `<g transform="translate(${f(x)},${f(y)})">${petals.join('')}</g>`;
}

// What a leaf leaves behind in winter: its shoot, forked, reaching the way the leaf hung.
function bareTwig({ x, y, size, radians }, rand) {
  const line = (x0, y0, angle, length, width) => {
    const x1 = x0 + Math.sin(angle) * length;
    const y1 = y0 - Math.cos(angle) * length;
    const bend = (rand() - 0.5) * length * 0.3;
    const mx = (x0 + x1) / 2 + Math.cos(angle) * bend;
    const my = (y0 + y1) / 2 + Math.sin(angle) * bend;
    return {
      at: [x1, y1],
      d: `<path d="M${f(x0)},${f(y0)} Q${f(mx)},${f(my)} ${f(x1)},${f(y1)}" fill="none" stroke="#000" stroke-width="${f(width)}" stroke-linecap="round"/>`,
    };
  };
  const first = line(x, y, radians, size * (0.45 + rand() * 0.2), size * 0.07);
  const side = rand() < 0.5 ? -1 : 1;
  const on = line(...first.at, radians + side * 0.3, size * (0.35 + rand() * 0.2), size * 0.05);
  const off = line(...first.at, radians - side * 0.75, size * (0.3 + rand() * 0.2), size * 0.042);
  // A bud closes each shoot.
  const bud = `<circle cx="${f(on.at[0])}" cy="${f(on.at[1])}" r="${f(size * 0.045)}"/>`;
  return first.d + on.d + off.d + bud;
}

// What hangs at a leaf's place in each season. A leaf comes with its drawing, the point
// on the vine it grows from (x, y), the end of its stalk (sx, sy), its size and its
// angle. Every season draws within the leaf's own bounds, and rolls its own dice.
const smaller = ({ sx, sy, drawn }, scale) =>
  `<g transform="translate(${f(sx)},${f(sy)}) scale(${f(scale * 100) / 100}) translate(${f(-sx)},${f(-sy)})">${drawn}</g>`;
const seasons = {
  summer: { file: 'canopy.svg', hang: (leaf) => leaf.drawn },
  autumn: {
    file: 'canopy-autumn.svg',
    // A good third have come down; their bare shoots stay.
    hang: (leaf, rand) => (rand() < 0.62 ? leaf.drawn : bareTwig(leaf, rand)),
  },
  winter: {
    file: 'canopy-winter.svg',
    // One leaf in twelve holds on.
    hang: (leaf, rand) => (rand() < 0.08 ? smaller(leaf, 0.7) : bareTwig(leaf, rand)),
  },
  spring: {
    file: 'canopy-spring.svg',
    // Young leaves, not all of them out yet, and the vine in blossom.
    hang: (leaf, rand) => {
      const young = rand() < 0.7 ? smaller(leaf, 0.5 + rand() * 0.2) : '';
      const flowers = [0.15, 0.5].map((along, i) => {
        if (rand() < 0.3) return '';
        const away = leaf.size * along;
        const spread = leaf.size * 0.22 * (i ? 1 : -1);
        return blossom(
          leaf.x + Math.sin(leaf.radians) * away + spread,
          leaf.y - Math.cos(leaf.radians) * away,
          leaf.size * (0.18 + rand() * 0.08)
        );
      });
      return young + flowers.join('');
    },
  },
};

// A vine enters from the top edge and wanders across the canopy.
function vine(rand, opts, depth, hang) {
  const { startX, droop, span, leafCount, leafSize, kinds } = opts;
  const { crisp, points } = depth;
  const p0 = [startX, -40];
  const p1 = [startX + span * 0.25, droop * 0.9];
  const p2 = [startX + span * 0.7, droop * 1.25];
  const p3 = [startX + span, droop * 0.35 - 40];
  const at = (t) => {
    const u = 1 - t;
    return [
      u ** 3 * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t ** 3 * p3[0],
      u ** 3 * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t ** 3 * p3[1],
    ];
  };
  const pt = (p) => p.map(f).join(',');
  const bounds = box();
  for (let i = 0; i <= 20; i++) bounds.add(...at(i / 20), leafSize * 0.05);
  const parts = [
    `<path d="M${pt(p0)} C${pt(p1)} ${pt(p2)} ${pt(p3)}" fill="none" stroke="#000" stroke-width="${f(leafSize * 0.06)}" stroke-linecap="round"/>`,
  ];
  for (let i = 0; i < leafCount; i++) {
    const t = (i + 0.5 + (rand() - 0.5) * 0.6) / leafCount;
    const [x, y] = at(t);
    const kind = kinds[Math.floor(rand() * kinds.length)];
    // Crisp leaves come in three sizes; small grape leaves would read as stars.
    const sizes = kind === 'grape' ? [0.8, 1, 1.2] : [0.6, 0.85, 1.1];
    const size = crisp
      ? leafSize * sizes[Math.floor(rand() * 3)] * (0.92 + rand() * 0.16)
      : leafSize * (0.7 + rand() * 0.6);
    // Leaves hang from the vine, so they point mostly downwards.
    const angle = 180 + (rand() - 0.5) * 110;
    const radians = (angle * Math.PI) / 180;
    // Far leaves stand off the vine on longer shoots, so that the bough is a loose spray
    // with light between the leaves and not a solid band.
    const stalk = size * (crisp ? 0.25 : 0.25 + rand() * 1.1);
    const sx = x + Math.sin(radians) * -stalk;
    const sy = y + Math.cos(radians) * stalk;
    const drawn = [
      `<path d="M${f(x)},${f(y)} L${f(sx)},${f(sy)}" fill="none" stroke="#000" stroke-width="${f(size * 0.03)}"/>`,
    ];
    if (crisp) {
      // Leaves turned away from the light cast narrower shadows.
      const turn = 0.55 + rand() * 0.45;
      const leaf = outline(
        kind === 'grape' ? grapeOutline(rand) : kiwiOutline(rand),
        size * 1.15,
        points
      );
      drawn.push(
        `<g transform="translate(${f(sx)},${f(sy)}) rotate(${f(angle)}) scale(${f(turn * 100) / 100},1)">${leaf}</g>`
      );
    } else {
      const leaf = kind === 'grape' ? grapeLeaf(size) : kiwiLeaf(size);
      drawn.push(`<g transform="translate(${f(sx)},${f(sy)}) rotate(${f(angle)})">${leaf}</g>`);
    }
    // The leaf's blade lies ahead of the stalk's end, within about one leaf size.
    const reach = size * (crisp ? 0.36 : 0.45);
    const centre = [sx + Math.sin(radians) * reach, sy - Math.cos(radians) * reach];
    const radius = size * (crisp ? 0.86 : 0.78);
    bounds.add(...centre, radius);
    parts.push(hang({ x, y, sx, sy, size, radians, drawn: drawn.join('') }));
    if (crisp && rand() < 0.2) {
      parts.push(curl(x, y, rand));
      bounds.add(x, y + 60, 75);
    } else if (!crisp && rand() < 0.35) {
      parts.push(tendril(x, y, rand));
      bounds.add(x, y + 40, 60);
    }
  }
  return { body: parts.join(''), bounds };
}

// How far a layer hangs from the page decides how its shadow falls: far from it, the
// shadow is large, soft and pale, as when a spotlight is thrown out of focus; close to
// it, the leaf's real outline shows, dark and crisp. The blur is drawn into the mask, so
// the browser never has to filter a moving layer.
const depths = [
  {
    name: 'far',
    seed: 1592,
    blur: 9,
    opacity: 0.5,
    crisp: false,
    // Slow and heavy background wash: one full-width depth plane keeps soft foliage
    // parallax without stacking multiple blurred compositor layers.
    hingeX: 0.38,
    period: 18.5,
    phase: 0.12,
    vines: [
      {
        startX: -760,
        droop: 245,
        span: 760,
        leafCount: 12,
        leafSize: 106,
        kinds: ['grape', 'kiwi'],
      },
      {
        startX: -80,
        droop: 210,
        span: 1560,
        leafCount: 18,
        leafSize: 100,
        kinds: ['grape', 'grape', 'kiwi'],
      },
      {
        startX: 140,
        droop: 95,
        span: 1360,
        leafCount: 14,
        leafSize: 88,
        kinds: ['kiwi', 'grape'],
      },
      {
        startX: 1460,
        droop: 235,
        span: 700,
        leafCount: 11,
        leafSize: 106,
        kinds: ['kiwi', 'grape'],
      },
    ],
  },
  {
    name: 'mid',
    seed: 733,
    blur: 4,
    opacity: 0.66,
    crisp: true,
    // blur: 4 softens fine teeth, so 28 vertices read identically to 48 at far lower cost.
    points: 28,
    hingeX: 0.62,
    period: 12.2,
    phase: 0.58,
    vines: [
      {
        startX: -540,
        droop: 295,
        span: 470,
        leafCount: 5,
        leafSize: 96,
        kinds: ['kiwi', 'grape'],
      },
      {
        startX: 160,
        droop: 255,
        span: 490,
        leafCount: 6,
        leafSize: 94,
        kinds: ['grape', 'kiwi'],
      },
      {
        startX: 840,
        droop: 295,
        span: 470,
        leafCount: 6,
        leafSize: 96,
        kinds: ['kiwi', 'grape', 'grape'],
      },
      {
        startX: 1680,
        droop: 280,
        span: 450,
        leafCount: 5,
        leafSize: 96,
        kinds: ['grape', 'kiwi'],
      },
    ],
  },
  {
    name: 'near',
    seed: 2318,
    blur: 1.6,
    opacity: 0.88,
    crisp: true,
    // 44 vertices keep toothed grape and kiwi silhouettes crisp while halving path size.
    points: 44,
    // Light foreground twigs answer the wind more quickly and out of phase with far/mid.
    hingeX: 0.48,
    period: 7.4,
    phase: 0.83,
    vines: [
      {
        startX: -60,
        droop: 350,
        span: 520,
        leafCount: 6,
        leafSize: 92,
        kinds: ['grape', 'kiwi'],
      },
      {
        startX: 640,
        droop: 150,
        span: 390,
        leafCount: 4,
        leafSize: 74,
        kinds: ['grape', 'kiwi'],
      },
      {
        startX: 1180,
        droop: 400,
        span: 510,
        leafCount: 7,
        leafSize: 96,
        kinds: ['kiwi', 'grape', 'kiwi'],
      },
      {
        startX: 1920,
        droop: 320,
        span: -400,
        leafCount: 5,
        leafSize: 92,
        kinds: ['grape', 'kiwi'],
      },
      {
        startX: -340,
        droop: 300,
        span: -330,
        leafCount: 4,
        leafSize: 92,
        kinds: ['kiwi', 'grape'],
      },
    ],
  },
];

// Draw all three depth planes, then stack them vertically with a gap so no blur bleeds
// between masks. Each plane spans the stage horizontally so only three compositor layers
// animate on any viewport.
const GAP = 6;
function drawSheet(season) {
  const cells = [];
  const layout = depths.map((depth) => {
    const rand = rng(depth.seed);
    // The season's own dice, so that it cannot move a leaf's place.
    const dice = rng(depth.seed + 1);
    grain = depth.crisp ? 10 : 1;
    const pad = depth.blur * 3 + 4;
    const drawn = depth.vines.map((v) => vine(rand, v, depth, (leaf) => season.hang(leaf, dice)));
    const bounds = box();
    for (const v of drawn) {
      bounds.add(v.bounds.x0, v.bounds.y0);
      bounds.add(v.bounds.x1, v.bounds.y1);
    }
    // Clamp horizontally to the stage (+ blur pad) so off-stage tails do not bloat the SVG.
    const x = Math.max(STAGE.x - Math.ceil(pad), Math.floor(bounds.x0 - pad));
    const x1 = Math.min(STAGE.x + STAGE.w + Math.ceil(pad), Math.ceil(bounds.x1 + pad));
    const y = Math.floor(bounds.y0 - pad);
    const made = {
      depth,
      body: drawn.map((v) => v.body).join(''),
      x,
      y,
      w: x1 - x,
      h: Math.ceil(bounds.y1 + pad) - y,
    };
    cells.push(made);
    return {
      name: depth.name,
      cell: made,
      hinge: [STAGE.x + STAGE.w * depth.hingeX, -40],
      period: depth.period,
      phase: depth.phase,
    };
  });

  let sheetW = 0;
  let sheetH = 0;
  {
    let y = 0;
    for (const c of cells) {
      c.sx = 0;
      c.sy = y;
      y += c.h + GAP;
      sheetW = Math.max(sheetW, c.w);
      sheetH = Math.max(sheetH, c.sy + c.h);
    }
  }

  // Bake the canopy's downward fade (#000 28% -> transparent 96% of STAGE.h) right into
  // the SVG mask, so CSS applies one mask per plane with no mask-composite pass.
  const FADE_START = Math.round(STAGE.h * 0.28);
  const FADE_END = Math.round(STAGE.h * 0.96);
  const fadeDefs =
    `<linearGradient id="fg" gradientUnits="userSpaceOnUse" x1="0" y1="${FADE_START}" x2="0" y2="${FADE_END}">` +
    `<stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#000"/></linearGradient>` +
    `<mask id="fm" maskUnits="userSpaceOnUse" x="-1400" y="-400" width="4800" height="${FADE_END + 600}">` +
    `<rect x="-1400" y="-400" width="4800" height="${FADE_START + 400}" fill="#fff"/>` +
    `<rect x="-1400" y="${FADE_START}" width="4800" height="${FADE_END - FADE_START}" fill="url(#fg)"/></mask>`;

  const filters = depths
    .map(
      (d) =>
        `<filter id="${d.name}" x="-5%" y="-25%" width="110%" height="150%"><feGaussianBlur stdDeviation="${d.blur}"/></filter>`
    )
    .join('');
  const clips = cells
    .map(
      (c, i) =>
        `<clipPath id="c${i}"><rect x="${c.sx}" y="${c.sy}" width="${c.w}" height="${c.h}"/></clipPath>`
    )
    .join('');
  const groups = cells
    .map((c, i) => {
      const fadeAttr = c.y + c.h > FADE_START ? ' mask="url(#fm)"' : '';
      return `<g clip-path="url(#c${i})"><g transform="translate(${c.sx - c.x},${c.sy - c.y})"><g${fadeAttr}><g filter="url(#${c.depth.name})" opacity="${c.depth.opacity}">${c.body}</g></g></g></g>`;
    })
    .join('');
  const sheet = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${sheetW} ${sheetH}" width="${sheetW}" height="${sheetH}" preserveAspectRatio="none"><defs>${fadeDefs}${filters}${clips}</defs>${groups}</svg>\n`;
  return { sheet, sheetW, sheetH, cells, layout };
}

// Everything the component needs to hang a depth plane, as percentages: its box on the
// stage, its hinge within that box, and the CSS mask size and position that select its
// strip of the sheet.
const pc = (n) => Math.round(n * 1e4) / 100;
function place(plane, frame, { sheetW, sheetH }) {
  const c = plane.cell;
  return {
    box: [
      pc((c.x - frame.x) / frame.w),
      pc((c.y - frame.y) / frame.h),
      pc(c.w / frame.w),
      pc(c.h / frame.h),
    ],
    hinge: [pc((plane.hinge[0] - c.x) / c.w), pc((plane.hinge[1] - c.y) / c.h)],
    sheet: [
      pc(sheetW / c.w),
      pc(sheetH / c.h),
      sheetW === c.w ? 0 : pc(c.sx / (sheetW - c.w)),
      sheetH === c.h ? 0 : pc(c.sy / (sheetH - c.h)),
    ],
    period: Math.round(plane.period * 10) / 10,
    phase: Math.round(plane.phase * 100) / 100,
  };
}

mkdirSync('public/grotto', { recursive: true });
const manifests = Object.entries(seasons).map(([name, season]) => {
  const drawn = drawSheet(season);
  writeFileSync(`public/grotto/${season.file}`, drawn.sheet);
  console.log(
    `${name}: ${season.file} ${drawn.sheet.length} B, ${drawn.sheetW} x ${drawn.sheetH}, ${drawn.cells.length} depth planes`
  );
  return JSON.stringify({
    stage: { ratio: `${STAGE.w} / ${STAGE.h}` },
    depths: drawn.layout.map((plane) => ({ name: plane.name, ...place(plane, STAGE, drawn) })),
  });
});
if (new Set(manifests).size !== 1) throw new Error('The seasons must share one layout');

// Formatted as the repository's formatter would, so that the check on formatting and a
// rerun of this script agree about the file.
const json = 'src/data/canopy.json';
writeFileSync(json, await format(manifests[0], { ...(await resolveConfig(json)), filepath: json }));
