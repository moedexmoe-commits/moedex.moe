/**
 * Set the outbound link type of one site (moderator action, see set-link-type.yml).
 * Usage: SLUG=<slug> LINK_TYPE=<nofollow|dofollow|sponsored> node scripts/set-link-type.mjs
 * dofollow and sponsored are paid; the default link type is nofollow.
 */
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const DATA_DIR = process.env.DATA_DIR || 'data';
const slug = (process.env.SLUG ?? '').trim().toLowerCase();
const linkType = (process.env.LINK_TYPE ?? '').trim().toLowerCase();
if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) throw new Error(`Bad slug: ${slug}`);
if (!['nofollow', 'dofollow', 'sponsored'].includes(linkType)) throw new Error(`Bad link type: ${linkType}`);

const file = path.join(DATA_DIR, 'sites', `${slug}.json`);
const site = JSON.parse(await readFile(file, 'utf8'));
if (site.linkType === linkType) {
  console.log(`${slug}: linkType is already ${linkType} — nothing to do.`);
  process.exit(0);
}
site.linkType = linkType;
await writeFile(file, JSON.stringify(site, null, 2) + '\n');
console.log(`${slug}: linkType set to ${linkType}`);
