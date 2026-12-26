// "Herder of cat herders", in the homepage's bio, lets some cats out. The cats themselves
// are only fetched when someone asks for them.
const phrase = document.getElementById('herder');
if (phrase) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'herder-button';
  button.setAttribute('aria-pressed', 'false');
  button.append(...phrase.childNodes);
  phrase.append(button);

  let putAway: (() => void) | undefined;
  let asked = false;
  const set = async (out: boolean) => {
    asked = out;
    button.setAttribute('aria-pressed', String(out));
    putAway?.();
    putAway = undefined;
    if (!out) return;
    try {
      const { releaseCats } = await import('./cat-herd.ts');
      // Unless they changed their mind while the cats were on their way
      if (asked && !putAway) putAway = releaseCats();
    } catch {
      // The cats could not be fetched, so none are out, and the button says so.
      asked = false;
      button.setAttribute('aria-pressed', 'false');
    }
  };
  // Asked for less motion while they are out, the cats lie down; and the other way round.
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', () => {
    if (asked) void set(true);
  });
  button.addEventListener('click', () => void set(!asked));
  document.addEventListener('keydown', ({ key }) => {
    if (key === 'Escape' && asked) void set(false);
  });
}
