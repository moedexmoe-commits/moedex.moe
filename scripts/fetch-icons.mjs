/**
 * Fetch each site's favicon into public/icons/<slug>.webp (run: npm run icons).
 * Commit public/icons + set SITE.iconsBase to the GitHub-raw URL to serve logos from the repo.
 * Note: bytes are stored as-is (browsers sniff ico/png/webp); convert to real webp before committing if you add a converter.
 */
import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises';
import path from 'node:path';

const DIR = process.env.DATA_DIR ? `${process.env.DATA_DIR}/sites` : 'src/data/sites';
const OUT = process.env.ICONS_DIR || 'public/icons';
const force = process.argv.includes('--force');

const files = (await readdir(DIR)).filter((f) => f.endsWith('.json'));
const entries = [];
for (const f of files) {
  const data = JSON.parse(await readFile(path.join(DIR, f), 'utf8'));
  if (data.slug && data.url) entries.push(data);
}

await mkdir(OUT, { recursive: true });
const existing = new Set(await readdir(OUT).catch(() => []));
let ok = 0, skipped = 0, failed = 0;

for (const e of entries) {
  const file = `${e.slug}.webp`;
  if (existing.has(file) && !force) { skipped++; continue; }
  const origin = new URL(e.url).origin;
  try {
    const res = await fetch(`${origin}/favicon.ico`, { redirect: 'follow', signal: AbortSignal.timeout(10000), headers: { 'user-agent': 'MoedexIconFetcher/1.0' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    if (!buf.length) throw new Error('empty');
    await writeFile(path.join(OUT, file), buf);
    ok++;
    console.log(`ok      ${e.slug}`);
  } catch (err) {
    failed++;
    console.log(`FAILED  ${e.slug} (${origin}) — ${err.message}`);
  }
}
console.log(`Done: ${ok} fetched, ${skipped} skipped, ${failed} failed.`);
