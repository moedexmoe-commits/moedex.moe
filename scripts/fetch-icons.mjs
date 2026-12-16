/**
 * Fetch each site's logo (the icon the site declares in its HTML) into
 * <ICONS_DIR>/<slug>.webp (run: npm run icons). Icons are converted to real
 * WebP with sharp, resized to at most 96x96.
 *
 * Env: DATA_DIR (sites folder, default src/data/sites),
 *      ICONS_DIR (default public/icons)
 * Flags: --force re-fetches every icon even if a valid WebP already exists.
 */
import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises';
import path from 'node:path';

const DIR = process.env.DATA_DIR ? `${process.env.DATA_DIR}/sites` : 'src/data/sites';
const OUT = process.env.ICONS_DIR || 'public/icons';
const force = process.argv.includes('--force');
const UA = { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36' };

let sharp;
try { sharp = (await import('sharp')).default; }
catch { console.error('sharp is not installed. Run: npm install'); process.exit(1); }

const isWebp = (buf) => buf.length > 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP';

const files = (await readdir(DIR)).filter((f) => f.endsWith('.json'));
const entries = [];
for (const f of files) {
  const data = JSON.parse(await readFile(path.join(DIR, f), 'utf8'));
  if (data.slug && data.url) entries.push(data);
}

await mkdir(OUT, { recursive: true });
const existing = new Set(await readdir(OUT).catch(() => []));
let ok = 0, skipped = 0, failed = 0;

async function fetchBuf(url, timeout = 12000) {
  const res = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(timeout), headers: UA });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (!buf.length) throw new Error('empty response');
  return buf;
}

/** Icon URLs declared in a page's HTML, best first: apple-touch-icon, then icon links. */
function declaredIcons(html, base) {
  const rank = (rel) => {
    const r = (rel || '').toLowerCase();
    if (r.includes('apple-touch-icon')) return 0;
    if (r.includes('icon')) return 1;
    return 9;
  };
  const out = [];
  for (const m of html.matchAll(/<link\b[^>]*>/gi)) {
    const tag = m[0];
    const rel = tag.match(/\brel\s*=\s*["']([^"']+)["']/i)?.[1] ?? '';
    const href = tag.match(/\bhref\s*=\s*["']([^"']+)["']/i)?.[1];
    if (!href || rank(rel) > 1) continue;
    try { out.push({ url: new URL(href, base).href, rank: rank(rel) }); } catch {}
  }
  return out.sort((a, b) => a.rank - b.rank).map((x) => x.url);
}

for (const e of entries) {
  const file = `${e.slug}.webp`;
  const dest = path.join(OUT, file);
  if (existing.has(file) && !force) {
    try {
      const prev = await readFile(dest);
      if (isWebp(prev)) { skipped++; continue; }
      console.log(`re-fetch ${e.slug} (existing file is not WebP)`);
    } catch { /* unreadable: re-fetch below */ }
  }
  let pageUrl;
  try { pageUrl = new URL(e.url); } catch { failed++; console.log(`FAILED  ${e.slug} (bad URL ${e.url})`); continue; }
  const origin = pageUrl.origin;
  const candidates = [];
  try {
    const html = (await fetchBuf(pageUrl.href)).toString('utf8');
    candidates.push(...declaredIcons(html, pageUrl.href));
  } catch (err) {
    console.log(`html    ${e.slug} (${err.message}) — trying /favicon.ico`);
  }
  candidates.push(
    `${origin}/favicon.png`,
    `${origin}/apple-touch-icon.png`,
    `${origin}/favicon.ico`,
    `https://www.google.com/s2/favicons?domain=${encodeURIComponent(pageUrl.hostname)}&sz=128`,
  );

  let done = false;
  for (const url of [...new Set(candidates)]) {
    try {
      const buf = await fetchBuf(url, 10000);
      const webp = await sharp(buf).resize(96, 96, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
      if (!isWebp(webp)) throw new Error('conversion did not produce WebP');
      await writeFile(dest, webp);
      console.log(`ok      ${e.slug} <- ${url} (${webp.length} bytes)`);
      ok++; done = true; break;
    } catch (err) {
      console.log(`        ${e.slug}: ${url} — ${err.message}`);
    }
  }
  if (!done) { failed++; console.log(`FAILED  ${e.slug} (${origin}) — no usable icon found`); }
}
console.log(`Done: ${ok} fetched, ${skipped} skipped, ${failed} failed.`);
