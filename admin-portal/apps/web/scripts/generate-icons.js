/**
 * Writes src/data/icons.json: every Font Awesome Free Solid icon with its English search terms
 * and categories, from the installed package's metadata. Run `pnpm generate:icons` after
 * upgrading @fortawesome/fontawesome-free and commit the result; a unit test checks it matches.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stdout } from 'node:process';
import { parse } from 'yaml';

const require = createRequire(import.meta.url);
const metadata = join(
  dirname(require.resolve('@fortawesome/fontawesome-free/package.json')),
  'metadata',
);
const icons = parse(readFileSync(join(metadata, 'icons.yml'), 'utf8'));
const categories = parse(readFileSync(join(metadata, 'categories.yml'), 'utf8'));

const solid = Object.keys(icons)
  .filter((name) => icons[name].styles.includes('solid'))
  .sort();

const categoriesOf = new Map(solid.map((name) => [name, []]));
const offered = [];
for (const [id, category] of Object.entries(categories)) {
  const members = category.icons.filter((name) => categoriesOf.has(name));
  if (members.length === 0) continue;
  offered.push({ id, label: category.label });
  for (const name of members) categoriesOf.get(name).push(id);
}

const list = {
  categories: offered,
  icons: solid.map((name) => ({
    name,
    label: icons[name].label,
    codePoint: parseInt(icons[name].unicode, 16),
    terms: icons[name].search.terms.map(String),
    categories: categoriesOf.get(name),
  })),
};

writeFileSync(
  join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'data', 'icons.json'),
  `${JSON.stringify(list)}\n`,
);
stdout.write(`${list.icons.length} icons, ${list.categories.length} categories\n`);
