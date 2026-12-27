/**
 * Convert an approved submission issue into a draft site JSON + PR (see issue-to-site.yml).
 * The draft is MEANT to fail the build (empty tags, TODO blurb) until a human fills it in —
 * nothing visitor-provided is published unreviewed, and the note is never copied into the blurb.
 */
import { readFile, readdir, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';

const DATA_DIR = process.env.DATA_DIR || 'src/data';
const DIR = `${DATA_DIR}/sites`;
const title = process.env.ISSUE_TITLE ?? '';
const body = process.env.ISSUE_BODY ?? '';

const name = title.replace(/^\[[a-z]+\]\s*/i, '').trim();
const slug = name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

// Read a labeled line. Works for both the new Markdown list (`- **URL**: ...`)
// and the old plain format (`URL: ...`), so older issues still convert.
const field = (label) => {
  const re = new RegExp(`^(?:[-*]\\s*)?(?:\\*\\*)?${label}(?:\\*\\*)?:\\s*(.+?)\\s*$`, 'im');
  return body.match(re)?.[1]?.trim() ?? '';
};
// Extract a multi-line section introduced by "### Label" up to the next "### " or end.
const section = (label) => {
  const re = new RegExp(`###\\s*${label}\\s*\\n([\\s\\S]*?)(?=\\n###\\s|$)`, 'i');
  const m = body.match(re);
  return m ? m[1].trim() : '';
};
const rawUrl = field('URL').match(/^<?(https:\/\/[^\s>]+)>?/)?.[1];
let url;
if (rawUrl) {
  try {
    const u = new URL(rawUrl);
    u.search = '';
    u.hash = '';
    url = u.href;
  } catch {}
}
const category = field('Category').match(/^([a-z0-9-]+)/i)?.[1]?.toLowerCase();
const tags = field('Tags')
  .split(',').map((t) => t.trim().toLowerCase()).filter((t) => /^[a-z0-9-]+$/.test(t)).slice(0, 5);
const languages = field('Languages')
  .split(',').map((l) => l.trim().toLowerCase()).filter((l) => /^[a-z]{2}(-[a-z]{2})?$/.test(l)).slice(0, 8);
const region = field('Region').match(/^([a-z-]+)/i)?.[1]?.toLowerCase() ?? '';
// Link type: an issue label wins (sponsored > dofollow > nofollow).
// The body field "Link type: ..." is the fallback. Default is nofollow.
// dofollow and sponsored are paid link types.
const labels = (process.env.ISSUE_LABELS ?? '').split(',').map((l) => l.trim().toLowerCase());
const linkTypeField = (field('Link type') || field('Link')).toLowerCase();
const linkType = labels.includes('sponsored') ? 'sponsored'
  : labels.includes('dofollow') ? 'dofollow'
  : labels.includes('nofollow') ? 'nofollow'
  : linkTypeField === 'sponsored' ? 'sponsored'
  : linkTypeField === 'dofollow' ? 'dofollow'
  : 'nofollow';
const descEn = section('Description');
const descFr = section('Description \\(fr\\)');
const descAr = section('Description \\(ar\\)');
if (!slug || !url || !category) throw new Error('Could not read name, URL or category from the issue');

const cats = JSON.parse(await readFile(`${DATA_DIR}/categories.json`, 'utf8'));
if (!cats.some((c) => c.slug === category)) throw new Error(`Unknown category: ${category}`);

await mkdir(DIR, { recursive: true });
const files = (await readdir(DIR)).filter((f) => f.endsWith('.json'));
if (files.includes(`${slug}.json`)) {
  // Site already exists: only update its link type when the issue changed it.
  const file = path.join(DIR, `${slug}.json`);
  const site = JSON.parse(await readFile(file, 'utf8'));
  if (site.linkType === linkType) {
    console.log(`Site ${slug} already exists — nothing to do.`);
    process.exit(0);
  }
  site.linkType = linkType;
  await writeFile(file, JSON.stringify(site, null, 2) + '\n');
  console.log(`Site ${slug} already exists — linkType set to ${linkType}`);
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
  blurb: descEn.length >= 80 && descEn.length <= 400 ? descEn : 'TODO',
  ...(descFr || descAr ? { blurbI18n: { ...(descFr ? { fr: descFr } : {}), ...(descAr ? { ar: descAr } : {}) } } : {}),
  languages: languages.length ? languages : ['en'],
  ...(region ? { region } : {}),
  nsfw: tags.includes('nsfw'),
  status: 'up',
  checkedAt: today,
  addedAt: today,
  featured: false,
  linkType,
};
await writeFile(path.join(DIR, `${slug}.json`), JSON.stringify(draft, null, 2) + '\n');
console.log(`Draft written: ${slug}.json (rank ${rank} in ${category})`);
