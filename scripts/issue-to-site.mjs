/**
 * Convert an approved submission issue into a draft site JSON + PR (see issue-to-site.yml).
 * The draft is MEANT to fail the build (empty tags, TODO blurb) until a human fills it in —
 * nothing visitor-provided is published unreviewed, and the note is never copied into the blurb.
 */
import { readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const DATA_DIR = process.env.DATA_DIR || 'src/data';
const DIR = `${DATA_DIR}/sites`;
const title = process.env.ISSUE_TITLE ?? '';
const body = process.env.ISSUE_BODY ?? '';

const name = title.replace(/^\[[a-z]+\]\s*/i, '').trim();
const slug = name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const url = body.match(/^URL:\s*(https:\/\/\S+)/m)?.[1];
const category = body.match(/^Category:\s*([a-z0-9-]+)/m)?.[1];
const tags = (body.match(/^Tags:\s*(.+)$/m)?.[1] ?? '')
  .split(',').map((t) => t.trim().toLowerCase()).filter((t) => /^[a-z0-9-]+$/.test(t)).slice(0, 5);
const languages = (body.match(/^Languages:\s*(.+)$/m)?.[1] ?? '')
  .split(',').map((l) => l.trim().toLowerCase()).filter((l) => /^[a-z]{2}(-[a-z]{2})?$/.test(l)).slice(0, 8);
const region = (body.match(/^Region:\s*([a-z-]+)/m)?.[1] ?? '').trim();
if (!slug || !url || !category) throw new Error('Could not read name, URL or category from the issue');

const cats = JSON.parse(await readFile(`${DATA_DIR}/categories.json`, 'utf8'));
if (!cats.some((c) => c.slug === category)) throw new Error(`Unknown category: ${category}`);

const files = (await readdir(DIR)).filter((f) => f.endsWith('.json'));
if (files.includes(`${slug}.json`)) {
  console.log(`Site ${slug} already exists — nothing to do.`);
  process.exit(0);
}

// next free rank in this category
let rank = 1;
for (const f of files) {
  const d = JSON.parse(await readFile(path.join(DIR, f), 'utf8'));
  if (d.category === category) rank = Math.max(rank, (d.rank ?? 0) + 1);
}

const today = new Date().toISOString().slice(0, 10);
const draft = {
  slug, name, url, category, rank,
  tags,                // visitor-selected tags (free, paid, nsfw, new…)
  blurb: 'TODO',       // too short on purpose: the build fails until you write the blurb yourself
  languages: languages.length ? languages : ['en'],
  ...(region ? { region } : {}),
  nsfw: tags.includes('nsfw'),
  status: 'up',
  checkedAt: today,
  addedAt: today,
  featured: false,
};
await writeFile(path.join(DIR, `${slug}.json`), JSON.stringify(draft, null, 2) + '\n');
console.log(`Draft written: ${slug}.json (rank ${rank} in ${category})`);
