/**
 * QUMS-35 (more icons): the picker offers every Font Awesome 7 Free Solid icon, today's 24
 * first, and the TVs' bundled font draws every one of them.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import icons from '../src/data/icons.json';
import { type IconList, searchIcons, suggestedIcons } from '../src/data/icons';
import { QUEUE_ICONS } from '../src/data/queues';
import { glyphsOf } from './cmap';

const list: IconList = icons;
const metadata = join(
  dirname(createRequire(import.meta.url).resolve('@fortawesome/fontawesome-free/package.json')),
  'metadata',
);

describe('the committed icon list', () => {
  const installed = parse(readFileSync(join(metadata, 'icons.yml'), 'utf8')) as Record<
    string,
    { styles: string[]; unicode: string; search: { terms: unknown[] } }
  >;
  const solid = Object.entries(installed).filter(([, v]) => v.styles.includes('solid'));

  it('holds the installed package’s solid icons, code points and terms', () => {
    expect(solid).toHaveLength(1422);
    expect(list.icons).toHaveLength(solid.length);
    const byName = new Map(list.icons.map((i) => [i.name, i]));
    for (const [name, meta] of solid) {
      expect(byName.get(name)?.codePoint, name).toBe(parseInt(meta.unicode, 16));
      expect(byName.get(name)?.terms, name).toEqual(meta.search.terms.map(String));
    }
  });

  it('has the 24 suggested icons, in their order', () => {
    expect(suggestedIcons(list.icons).map((i) => i.codePoint)).toEqual(
      QUEUE_ICONS.map((i) => i.codePoint),
    );
  });

  it('only offers categories that hold an icon, and icons in known categories', () => {
    const ids = new Set(list.categories.map((c) => c.id));
    expect(ids.size).toBeGreaterThan(50);
    for (const i of list.icons) for (const c of i.categories) expect(ids.has(c), i.name).toBe(true);
  });
});

describe('searchIcons', () => {
  it('finds the tooth (0xf5c9) first when typing tooth', () => {
    expect(searchIcons(list.icons, 'tooth')[0]?.codePoint).toBe(0xf5c9);
  });

  it('matches Font Awesome’s search terms, not only names', () => {
    const hit = searchIcons(list.icons, 'dentist').map((i) => i.name);
    expect(hit).toContain('tooth');
  });

  it('needs every word typed and finds nothing for gibberish', () => {
    expect(searchIcons(list.icons, 'tooth xyzzy')).toEqual([]);
  });

  it('returns everything for an empty search', () => {
    expect(searchIcons(list.icons, '  ')).toHaveLength(1422);
  });
});

describe('the TV font', () => {
  it('draws every offered icon', () => {
    const font = readFileSync(
      join(import.meta.dirname, '../../../../android-tv/ui/src/main/res/font/fa_solid_900.otf'),
    );
    const drawn = glyphsOf(font);
    const missing = list.icons.filter((i) => !drawn.has(i.codePoint)).map((i) => i.name);
    expect(missing).toEqual([]);
  });
});
