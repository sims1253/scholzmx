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
    const { releaseCats } = await import('./cat-herd.ts');
    // Changed their mind while the cats were on their way
    if (asked && !putAway) putAway = releaseCats();
  };
  button.addEventListener('click', () => void set(!asked));
  document.addEventListener('keydown', ({ key }) => {
    if (key === 'Escape' && asked) void set(false);
  });
}
