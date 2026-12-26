// The almanac in the footer (src/components/Almanac.astro): reads the season and the moon,
// and turns the year on a press. The head script in BaseLayout decides the season and puts
// it on the root element; a season chosen here lasts for the visit.
import { litMoon, moonPhase, phaseName } from '../lib/moon';

const SEASONS = ['spring', 'summer', 'autumn', 'winter'] as const;
type Season = (typeof SEASONS)[number];

declare global {
  interface Window {
    grottoSeason?: Season;
  }
}

const root = document.documentElement;
const almanac = document.getElementById('almanac');

const seasonNow = (): Season =>
  SEASONS.find((season) => season === root.dataset.season) ?? 'summer';
const seasonAfter = (season: Season): Season =>
  SEASONS[(SEASONS.indexOf(season) + 1) % SEASONS.length] ?? 'summer';

function read(): void {
  const season = seasonNow();
  const phase = moonPhase(new Date());
  const reading = almanac?.querySelector('[data-reading]');
  if (!almanac || !reading) return;
  almanac.querySelector('[data-moon]')?.setAttribute('d', litMoon(phase, 8));
  reading.textContent = `${season[0]?.toUpperCase()}${season.slice(1)}, under a ${phaseName(phase)}`;
  almanac.title = `Turn the year to ${seasonAfter(season)}`;
  almanac.dataset.read = '';
}

// Fetch the next season's leaves first, so the canopy is never bare in between. CSS masks
// are fetched in CORS mode; asking the same way lets the mask reuse this copy.
async function fetchLeaves(season: Season): Promise<void> {
  const leaves = new Image();
  leaves.crossOrigin = '';
  leaves.src = season === 'summer' ? '/grotto/canopy.svg' : `/grotto/canopy-${season}.svg`;
  await leaves.decode().catch(() => {
    // Offline, the year still turns; the leaves come when they can.
  });
}

let turning = false;
async function turnYear(): Promise<void> {
  if (turning) return;
  turning = true;
  const next = seasonAfter(seasonNow());
  await fetchLeaves(next);
  const turn = () => {
    window.grottoSeason = next;
    try {
      sessionStorage.setItem('season', next);
    } catch {
      // Without storage the choice holds for this page.
    }
    window.grottoSky?.();
    read();
  };
  // The same short cross-fade as when the light changes (modern.css).
  if ('startViewTransition' in document && !matchMedia('(prefers-reduced-motion: reduce)').matches)
    await document.startViewTransition(turn).updateCallbackDone;
  else turn();
  turning = false;
}

almanac?.addEventListener('click', () => void turnYear());
read();

// A page prepared before the click, or kept for the back button, may have missed the year
// being turned on the page in front of it.
function catchUp(): void {
  try {
    // Storage knows of the later choice; this page's memory only stands in without it.
    if (sessionStorage.getItem('season')) delete window.grottoSeason;
  } catch {
    // Without storage, what this page remembers is all there is.
  }
  window.grottoSky?.();
  read();
}
document.addEventListener('prerenderingchange', catchUp);
addEventListener('pageshow', (event) => {
  if (event.persisted) catchUp();
});
// The day moves on while the page is open, and now and then the season or the moon with it.
setInterval(catchUp, 5 * 60_000);
