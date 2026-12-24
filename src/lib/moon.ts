// The moon's phase from the date alone: the mean lunar month counted from a known new moon.
// It is within about half a day of the true phase, which no drawing this small can show.
const LUNAR_MONTH = 29.530588853 * 86_400_000;
const NEW_MOON = Date.UTC(2000, 0, 6, 18, 14);

const NAMES = [
  'new moon',
  'waxing crescent',
  'waxing half moon',
  'waxing gibbous moon',
  'full moon',
  'waning gibbous moon',
  'waning half moon',
  'waning crescent',
] as const;

/** 0 at new moon, 0.5 at full moon, up to but not including 1. */
export function moonPhase(date: Date): number {
  const months = (date.getTime() - NEW_MOON) / LUNAR_MONTH;
  return months - Math.floor(months);
}

export function phaseName(phase: number): string {
  return NAMES[Math.round(phase * 8) % 8] ?? NAMES[0];
}

/** SVG path of the lit part of a moon of radius `r` around 0,0, as seen from the north. */
export function litMoon(phase: number, r: number): string {
  const waxing = phase < 0.5;
  const crescent = phase < 0.25 || phase > 0.75;
  // Down the lit limb, then back up the terminator, an ellipse as wide as its tilt shows.
  const limb = `M0 ${-r}A${r} ${r} 0 0 ${waxing ? 1 : 0} 0 ${r}`;
  const width = Math.abs(Math.cos(phase * 2 * Math.PI)) * r;
  return `${limb}A${width.toFixed(2)} ${r} 0 0 ${waxing === crescent ? 0 : 1} 0 ${-r}Z`;
}
