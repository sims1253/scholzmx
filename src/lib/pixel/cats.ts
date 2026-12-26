// The cats, drawn pixel by pixel. k outline, b fur, d stripes, l belly and muzzle, e eyes,
// n nose; a space is see-through. All of them face right except the sleeper.

const BODY = [
  '  kk                    ',
  ' kbdk           k   k   ',
  ' kbk           kbk kbk  ',
  ' kdk           kbbkbbk  ',
  ' kbbk          kbdbdbbk ',
  '  kbbkkkkkkkkkkbbebbebk ',
  '   kbbdbbdbbdbbbbbbnbbk ',
  '    kbbdbbdbbdbbbbllllk ',
  '    kbbbbbbbbbbbbkkkkk  ',
  '    kbbbbbbbbbbbbk      ',
  '    kbbbllllllbbbk      ',
];

const LEGS = [
  [
    '    kbbkkkkkkkbbbk      ',
    '    kbkbk   kbkbk       ',
    '   kbk kbk kbk kbk      ',
    '   kk   kk kk   kk      ',
  ],
  [
    '    kbbkkkkkkkbbbk      ',
    '    kbkbk   kbkbk       ',
    '    kbkbk   kbkbk       ',
    '    kk kk   kk kk       ',
  ],
  [
    '    kbbkkkkkkkbbbk      ',
    '     kbbk    kbbk       ',
    '     kbbk    kbbk       ',
    '     kkkk    kkkk       ',
  ],
  [
    '    kbbkkkkkkkbbbk      ',
    '    kbkbk   kbkbk       ',
    '    kbk kbk kbk kbk     ',
    '    kk   kk kk   kk     ',
  ],
];

const SIT = [
  '      k    k            ',
  '     kbk  kbk           ',
  '     kbbkkbbk           ',
  '    kbbdbbdbbk          ',
  '    kbebbbbebk          ',
  '    kbbbnnbbbk          ',
  '     kllllllk           ',
  '      kkkkkkbk          ',
  '      kbllbbbdk         ',
  '      kbllbbdbbk   kk   ',
  '      kblbbbbbdbk kbdk  ',
  '      kblbbbbdbbk  kbk  ',
  '      kbbbkbbbbdbk kdk  ',
  '      kbkbkbbbbbbkkbbk  ',
  '      kbkbkbbbbbbbbbk   ',
  '      kkkkkkkkkkkkkk    ',
];

const SLEEP = [
  '         kkkkkkkk       ',
  '       kkbbdbbdbbkk     ',
  '   k  kbbdbbdbbdbbbk    ',
  '  kbkkbkbdbbdbbdbbbbk   ',
  '  kbbbbbkbbbbbbbbbdbk   ',
  ' kbdbbdbbkbbbbbbbbbbbk  ',
  ' kbkkbkkbkbbbbbbbbdbbk  ',
  ' kbbbnbbbkbbbbbbbbbbbk  ',
  '  kllllkkkkkkkkkbbbbk   ',
  '   kkkkbbdbbdbbdkbbk    ',
  '      kkkkkkkkkkkkk     ',
];

export const CAT_WIDTH = 24;
export const CAT_HEIGHT = 16;

const sheetRow = (rows: readonly string[]): readonly string[] => [
  ...Array.from({ length: CAT_HEIGHT - rows.length }, () => ' '.repeat(CAT_WIDTH)),
  ...rows,
];

/** Breathing in: the sleeper's back, behind its head, stands one pixel higher. */
const breatheIn = (rows: readonly string[]): readonly string[] =>
  rows.map((row, y) => {
    const above = rows[y + 1] ?? row;
    return y < 7 ? row.slice(0, 9) + above.slice(9) : row;
  });

/** Every pose, each 24 × 16 with its feet on the bottom row. */
export const CAT_POSES = {
  walk: LEGS.map((legs) => sheetRow([...BODY, ...legs])),
  sit: [sheetRow(SIT)],
  // Closed eyes are a line of fur-dark across the face
  blink: [sheetRow(SIT.map((row) => row.replaceAll('e', 'd')))],
  sleep: [sheetRow(SLEEP), breatheIn(['', ...sheetRow(SLEEP)].slice(1))],
} as const satisfies Record<string, readonly (readonly string[])[]>;

type Coat = Readonly<Record<string, number>>;

export const COATS = {
  ginger: { k: 0x3a1a12, b: 0xd07a30, d: 0x964a20, l: 0xf6d3a0, e: 0x2a1410, n: 0xe58f86 },
  ink: { k: 0x121016, b: 0x35313c, d: 0x24212a, l: 0x4a4552, e: 0xe8c547, n: 0x8a6a70 },
  ash: { k: 0x2a2a30, b: 0x8f9296, d: 0x5f6369, l: 0xe4e2da, e: 0x2c4a34, n: 0xd99a94 },
  cream: { k: 0x4a3528, b: 0xf0e2c6, d: 0xd3ab78, l: 0xfffaf0, e: 0x3a6a8a, n: 0xe58f86 },
  tansy: { k: 0x33220f, b: 0xb98a4a, d: 0x5e3d20, l: 0xf0e2c6, e: 0x4c6a2c, n: 0xc97a70 },
} as const satisfies Record<string, Coat>;

/** The front of a basket, and the rim behind whoever sits in it. */
export const BASKET = {
  palette: { k: 0x3a2414, b: 0xb07a3c, d: 0x7d5226, l: 0xdcae68, r: 0x5a3a1c, c: 0x8c3540 },
  back: [
    '  kkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkk  ',
    ' krrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrk ',
    ' krrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrk ',
  ],
  front: [
    'kkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkk',
    'klblblblblblblblblblblblblblblblblblblblblbk',
    'kbdbdbdbdbdbdbdbdbdbdbdbdbdbdbdbdbdbdbdbdbdk',
    ' kkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkk ',
    ' kllbddllbddllbddllbddllbddllbddllbddllbddk ',
    ' kddllbddllbddllbddllbddllbddllbddllbddllbk ',
    '  kbddllbddllbddllbddllbddllbddllbddllbddk  ',
    '  kllbddllbddllbddllbddllbddllbddllbddllbk  ',
    '   kddllbddllbddllbddllbddllbddllbddllbdk   ',
    '    kkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkk    ',
  ],
} as const;

export const HEART = {
  palette: { r: 0xc8404a, l: 0xf09a98 },
  rows: [' rr rr ', 'rlrrrrr', 'rrrrrrr', ' rrrrr ', '  rrr  ', '   r   '],
} as const;
