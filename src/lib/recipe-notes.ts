/**
 * Takes a recipe's rendered notes apart, so a layout can set each part where it is
 * needed. Works on the HTML the content collection renders.
 */

/** Notes that belong to one step. `step` is undefined for what comes before the first mark. */
export interface StepNotes {
  step?: string;
  html: string;
}

export interface NoteSection {
  /** The section's heading, as HTML; undefined for the opening. */
  heading?: string;
  text: string;
  figures: string[];
}

const MARK = /<!--\s*step:\s*([\w-]+)\s*-->/;
const RULE = /<hr\s*\/?>/g;
const FIGURE = /<figure[\s\S]*?<\/figure>/g;

/** Splits at the marks an author leaves in the text: `<!-- step: knead -->`. */
export function notesByStep(html: string): StepNotes[] {
  // Splitting on a pattern with one group alternates text and the group: text, id, text, …
  const [opening = '', ...rest] = html.replace(RULE, '').split(MARK);
  const notes: StepNotes[] = [{ html: opening }];
  for (let at = 0; at < rest.length; at += 2) {
    notes.push({ step: rest[at], html: rest[at + 1] ?? '' });
  }
  return notes.filter((note) => note.html.trim() !== '');
}

/** Splits at the second-level headings, with each section's pictures set apart. */
export function notesBySection(html: string): NoteSection[] {
  return html
    .replace(RULE, '')
    .split(/(?=<h2[\s>])/)
    .filter((part) => part.trim() !== '')
    .map((part) => ({
      heading: /<h2[\s\S]*?<\/h2>/.exec(part)?.[0],
      text: part.replace(/<h2[\s\S]*?<\/h2>/, '').replace(FIGURE, ''),
      figures: part.match(FIGURE) ?? [],
    }));
}
