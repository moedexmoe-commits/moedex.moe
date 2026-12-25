/**
 * Validate data files without Astro (for CI in the public data repo and local checks).
 * Usage: node scripts/validate-data.mjs   (DATA_DIR defaults to ./data if present, else ./src/data)
 */
import { readFile, readdir, stat } from 'node:fs/promises';
import path from 'node:path';

const DATA_DIR = process.env.DATA_DIR || (await stat('data').then(() => 'data').catch(() => 'src/data'));
const SITES_DIR = path.join(DATA_DIR, 'sites');
const fail = (msg) => { console.error(`✗ ${msg}`); process.exitCode = 1; };

const categories = JSON.parse(await readFile(path.join(DATA_DIR, 'categories.json'), 'utf8'));
if (!Array.isArray(categories) || !categories.length) fail('categories.json must be a non-empty array');
const catSlugs = new Set(categories.map((c) => c?.slug).filter(Boolean));
if (catSlugs.size !== categories.length) fail('categories.json has missing or duplicate slugs');

const files = (await readdir(SITES_DIR)).filter((f) => f.endsWith('.json')).sort();
const slugRe = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const dateRe = /^\d{4}-\d{2}-\d{2}$/;
const seenSlug = new Set();
const seenRank = new Set();
const seenUrl = new Set();

for (const f of files) {
  const fileSlug = f.replace(/\.json$/, '');
  let s;
  try { s = JSON.parse(await readFile(path.join(SITES_DIR, f), 'utf8')); }
  catch (e) { fail(`${f}: invalid JSON (${e.message})`); continue; }
  const tag = s.slug || fileSlug;
  if (s.slug !== fileSlug) fail(`${f}: slug "${s.slug}" does not match file name`);
  if (!slugRe.test(String(s.slug ?? ''))) fail(`${tag}: slug must be kebab-case`);
  if (seenSlug.has(s.slug)) fail(`${tag}: duplicate slug`); seenSlug.add(s.slug);
  if (typeof s.name !== 'string' || s.name.length < 1 || s.name.length > 80) fail(`${tag}: bad name`);
  if (!catSlugs.has(s.category)) fail(`${tag}: unknown category ${s.category}`);
  if (!Number.isInteger(s.rank) || s.rank < 1) fail(`${tag}: rank must be a positive integer`);
  const rankKey = `${s.category}:${s.rank}`;
  if (seenRank.has(rankKey)) fail(`${tag}: duplicate rank ${s.rank} in ${s.category}`); seenRank.add(rankKey);
  let urlOk = false;
  try {
    const u = new URL(s.url);
    urlOk = u.protocol === 'https:' && !u.username && !u.password;
  } catch {}
  if (!urlOk || typeof s.url !== 'string' || !s.url.startsWith('https://')) fail(`${tag}: url must be a public https URL`);
  if (seenUrl.has(s.url)) fail(`${tag}: duplicate url ${s.url}`); seenUrl.add(s.url);
  if (typeof s.blurb !== 'string' || s.blurb.length < 80) fail(`${tag}: blurb needs >= 80 characters`);
  if (typeof s.blurb === 'string' && s.blurb.includes('TODO')) fail(`${tag}: blurb still contains TODO`);
  if (s.blurbI18n && typeof s.blurbI18n === 'object') {
    for (const loc of ['fr', 'ar']) {
      const v = s.blurbI18n[loc];
      if (v !== undefined && (typeof v !== 'string' || v.length < 80 || v.includes('TODO'))) fail(`${tag}: blurbI18n.${loc} needs >= 80 chars`);
    }
  }
  if (!Array.isArray(s.tags) || !s.tags.length) fail(`${tag}: needs >= 1 tag`);
  if (!dateRe.test(String(s.checkedAt ?? ''))) fail(`${tag}: checkedAt must be YYYY-MM-DD`);
  if (s.addedAt && !dateRe.test(String(s.addedAt))) fail(`${tag}: addedAt must be YYYY-MM-DD`);
  if (s.linkType !== undefined && !['nofollow', 'dofollow', 'sponsored'].includes(s.linkType)) fail(`${tag}: linkType must be "nofollow", "dofollow" or "sponsored"`);
  for (const code of s.languages ?? []) {
    if (!/^[a-z]{2}(-[A-Za-z]{2})?$/.test(code)) fail(`${tag}: bad language code ${code}`);
  }
}

// Games section data (optional file): games.json
for (const gamesPath of [path.join(DATA_DIR, 'games', 'games.json'), 'public/games/games.json']) {
  let rawGames;
  try { rawGames = await readFile(gamesPath, 'utf8'); } catch { continue; }
  let gd;
  try { gd = JSON.parse(rawGames); } catch (e) { fail(`${gamesPath}: invalid JSON (${e.message})`); continue; }
  if (!gd || !Array.isArray(gd.categories) || !gd.categories.length) { fail(`${gamesPath}: categories must be a non-empty array`); continue; }
  if (!Array.isArray(gd.games) || !gd.games.length) { fail(`${gamesPath}: games must be a non-empty array`); continue; }
  const gCats = new Set(gd.categories.map((c) => c?.slug).filter(Boolean));
  if (gCats.size !== gd.categories.length) fail(`${gamesPath}: duplicate or missing game category slug`);
  const seenGameSlug = new Set();
  for (const g of gd.games) {
    const tag = `game ${g?.slug ?? '?'}`;
    if (!slugRe.test(String(g?.slug ?? ''))) fail(`${tag}: bad slug`);
    if (seenGameSlug.has(g.slug)) fail(`${tag}: duplicate slug`); seenGameSlug.add(g.slug);
    if (typeof g.name !== 'string' || g.name.length < 1 || g.name.length > 80) fail(`${tag}: bad name`);
    let uOk = false;
    try { const u = new URL(g.url); uOk = u.protocol === 'https:' && !u.username && !u.password; } catch {}
    if (!uOk) fail(`${tag}: url must be a public https URL`);
    if (typeof g.repo !== 'string' || !/^https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+\/?$/.test(g.repo)) fail(`${tag}: repo must be a GitHub URL`);
    if (typeof g.license !== 'string' || !g.license.length || g.license.length > 40) fail(`${tag}: bad license`);
    if (!['browser', 'download'].includes(g.play)) fail(`${tag}: play must be browser or download`);
    if (!Array.isArray(g.cats) || !g.cats.length || g.cats.some((c) => !gCats.has(c))) fail(`${tag}: bad categories`);
    for (const k of ['en', 'fr', 'ar']) {
      const v = g[k];
      if (typeof v !== 'string' || v.length < 60 || v.length > 600) fail(`${tag}: ${k} needs 60-600 chars`);
    }
  }
  console.log(`✓ validate-data: ${gd.games.length} games OK (${gamesPath})`);
}

// AI agents section data (optional file): agents.json
for (const agentsPath of [path.join(DATA_DIR, 'ai-agents', 'agents.json'), 'public/ai-agents/agents.json']) {
  let rawAgents;
  try { rawAgents = await readFile(agentsPath, 'utf8'); } catch { continue; }
  let ai;
  try { ai = JSON.parse(rawAgents); } catch (e) { fail(`${agentsPath}: invalid JSON (${e.message})`); continue; }
  if (!ai || !Array.isArray(ai.categories) || !ai.categories.length) { fail(`${agentsPath}: categories must be a non-empty array`); continue; }
  if (!Array.isArray(ai.agents) || !ai.agents.length) { fail(`${agentsPath}: agents must be a non-empty array`); continue; }
  const aiCats = new Set(ai.categories.map((c) => c?.slug).filter(Boolean));
  const seenAiSlug = new Set();
  for (const a of ai.agents) {
    const tag = `ai-agent ${a?.slug ?? '?'}`;
    if (!slugRe.test(String(a?.slug ?? ''))) fail(`${tag}: bad slug`);
    if (seenAiSlug.has(a.slug)) fail(`${tag}: duplicate slug`); seenAiSlug.add(a.slug);
    if (typeof a.name !== 'string' || a.name.length < 1 || a.name.length > 80) fail(`${tag}: bad name`);
    let ok = false;
    try { const u = new URL(a.url); ok = u.protocol === 'https:' && !u.username && !u.password; } catch {}
    if (!ok) fail(`${tag}: url must be a public https URL`);
    if (!Array.isArray(a.cats) || a.cats.some((c) => !aiCats.has(c))) fail(`${tag}: bad categories`);
    for (const k of ['en', 'fr', 'ar']) {
      const v = a[k];
      if (typeof v !== 'string' || v.length < 80 || v.length > 600) fail(`${tag}: ${k} needs 80-600 chars`);
    }
  }
  console.log(`✓ validate-data: ${ai.agents.length} AI agents OK (${agentsPath})`);
}

// votes.json: slug -> { up: int >= 0, down: int >= 0 }
try {
  const votes = JSON.parse(await readFile(path.join(DATA_DIR, 'votes.json'), 'utf8'));
  if (!votes || typeof votes !== 'object' || Array.isArray(votes)) fail('votes.json must be an object');
  else for (const [slug, v] of Object.entries(votes)) {
    if (!v || !Number.isInteger(v.up) || !Number.isInteger(v.down) || v.up < 0 || v.down < 0) fail(`votes.json: bad counts for ${slug}`);
  }
} catch { fail('votes.json is missing or invalid'); }

if (!process.exitCode) console.log(`✓ validate-data: ${files.length} sites OK (${DATA_DIR})`);
