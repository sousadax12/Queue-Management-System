import { QUEUE_ICONS } from './queues';

export interface IconEntry {
  name: string;
  label: string;
  codePoint: number;
  /** Font Awesome's English search terms. */
  terms: string[];
  categories: string[];
}

export interface IconList {
  categories: { id: string; label: string }[];
  icons: IconEntry[];
}

/** Every Font Awesome 7 Free Solid icon, fetched as its own chunk when the picker opens. */
export async function loadIcons(): Promise<IconList> {
  return (await import('./icons.json')).default;
}

const words = (text: string) => text.toLowerCase().replace(/-/g, ' ');

/**
 * Icons whose name, label or search terms contain every word typed, best first: a name or
 * label that starts with the text, then one that contains it, then a term.
 */
export function searchIcons(icons: IconEntry[], text: string): IconEntry[] {
  const typed = words(text).split(/\s+/).filter(Boolean);
  if (typed.length === 0) return icons;
  const query = typed.join(' ');
  const ranked: { icon: IconEntry; rank: number }[] = [];
  for (const icon of icons) {
    const titles = [words(icon.name), words(icon.label)];
    const all = [...titles, ...icon.terms.map(words)];
    if (!typed.every((word) => all.some((s) => s.includes(word)))) continue;
    const rank = titles.some((t) => t.startsWith(query))
      ? 0
      : titles.some((t) => t.includes(query))
        ? 1
        : 2;
    ranked.push({ icon, rank });
  }
  return ranked.sort((a, b) => a.rank - b.rank).map((r) => r.icon);
}

/** Today's 24, in their order: the picker's Suggested group. */
export function suggestedIcons(icons: IconEntry[]): IconEntry[] {
  const byCode = new Map(icons.map((i) => [i.codePoint, i]));
  return QUEUE_ICONS.flatMap((s) => byCode.get(s.codePoint) ?? []);
}
