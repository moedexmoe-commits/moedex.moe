/**
 * Weekly link check (no deps, Node 18+). Run by .github/workflows/check-links.yml.
 * Sites live in src/data/sites/<slug>.json; this updates `status` there directly.
 * - 401/403/405/406/429/451/503 = "unknown" (bot protection — never judged, often hostile to datacenter IPs)
 * - 7 consecutive daily failures = status 'dead' (excluded from main lists, goes to graveyard)
 * - Recovery is automatic; domain changes are reported, never applied
 * - Never edits checkedAt (freshness must come from human review)
 * - Optional DISCORD_WEBHOOK_URL env posts a summary when sites die or move.
 * - src/data/link-skip.json (slugs or host suffixes) skips flaky hosts entirely.
 */
import { readFile, writeFile, readdir } from 'node:fs/promises';
import path from 'node:path';

const DATA_DIR = process.env.DATA_DIR || 'src/data';
const DIR = `${DATA_DIR}/sites`;
const STATE_FILE = `${DATA_DIR}/link-state.json`;
const SKIP_FILE = `${DATA_DIR}/link-skip.json`;
const REPORT_FILE = 'link-report.md';
const FAIL_LIMIT = 7;
const TIMEOUT_MS = 15000;
const CONCURRENCY = 8;
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

function browserHeaders(url) {
  let referer = '';
  try { const u = new URL(url); referer = `${u.protocol}//${u.host}/`; } catch {}
  return {
    'user-agent': UA,
    accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
    'accept-language': 'en-US,en;q=0.9',
    ...(referer ? { referer } : {}),
  };
}

const today = new Date().toISOString().slice(0, 10);
const host = (u) => new URL(u).hostname.replace(/^www\./, '');

async function check(url) {
  for (const method of ['HEAD', 'GET']) {
    try {
      const res = await fetch(url, {
        method,
        redirect: 'follow',
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: browserHeaders(url),
      });
      if (method === 'HEAD' && (res.status === 405 || res.status === 501)) continue;
      return { status: res.status, finalUrl: res.url };
    } catch (e) {
      if (method === 'GET') {
        return { status: 0, error: e.name === 'TimeoutError' ? 'timeout' : (e.cause?.code ?? e.message) };
      }
    }
  }
  return { status: 0, error: 'no response' };
}

function classify(r) {
  if (r.status >= 200 && r.status < 400) return 'ok';
  if ([401, 403, 405, 406, 429, 451, 503].includes(r.status)) return 'unknown';
  return 'fail';
}

async function pool(items, worker, n) {
  const out = new Array(items.length);
  let i = 0;
  async function next() {
    while (i < items.length) {
      const idx = i++;
      out[idx] = await worker(items[idx]);
    }
  }
  await Promise.all(Array.from({ length: n }, next));
  return out;
}

const files = (await readdir(DIR)).filter((f) => f.endsWith('.json')).sort();
const entries = [];
for (const f of files) {
  const data = JSON.parse(await readFile(path.join(DIR, f), 'utf8'));
  if (data.slug && data.url) entries.push({ file: path.join(DIR, f), data });
}

const skipList = JSON.parse(await readFile(SKIP_FILE, 'utf8').catch(() => '[]'));
const isSkipped = (d) => skipList.some((entry) => {
  try {
    const host = new URL(d.url).hostname.replace(/^www\./, '');
    return entry === d.slug || host === entry.replace(/^\./, '') || host.endsWith(entry.startsWith('.') ? entry : '.' + entry);
  } catch { return entry === d.slug; }
});
const skippedCount = entries.filter((e) => isSkipped(e.data)).length;
const checkable = entries.filter((e) => !isSkipped(e.data));

const state = JSON.parse(await readFile(STATE_FILE, 'utf8').catch(() => '{}'));
const report = { newlyDead: [], recovered: [], moved: [], failing: [], unknown: [] };

const results = await pool(checkable, async (e) => ({ e, r: await check(e.data.url) }), CONCURRENCY);

for (const { e, r } of results) {
  const d = e.data;
  const kind = classify(r);
  const s = state[d.slug] ?? { failures: 0 };
  const before = d.status ?? 'up';
  let target;

  if (kind === 'ok') {
    s.failures = 0;
    s.lastOk = today;
    if (before === 'dead') { target = 'up'; report.recovered.push(d.name); }
    if (r.finalUrl && host(r.finalUrl) !== host(d.url)) {
      report.moved.push(`${d.name}: ${d.url} -> ${r.finalUrl}`);
    }
  } else if (kind === 'unknown') {
    report.unknown.push(`${d.name} (HTTP ${r.status})`);
  } else {
    s.failures += 1;
    const why = r.error ?? `HTTP ${r.status}`;
    if (s.failures >= FAIL_LIMIT && before !== 'dead') {
      target = 'dead';
      report.newlyDead.push(`${d.name} (${why})`);
    } else {
      report.failing.push(`${d.name}: ${why}, failure ${s.failures} of ${FAIL_LIMIT}`);
    }
  }

  s.lastStatus = r.status;
  state[d.slug] = s;

  if (target && target !== before) {
    d.status = target;
    await writeFile(e.file, JSON.stringify(d, null, 2) + '\n');
  }
}

await writeFile(STATE_FILE, JSON.stringify(state, null, 2) + '\n');

const list = (title, items) =>
  items.length ? `### ${title} (${items.length})\n${items.map((x) => `- ${x}`).join('\n')}\n\n` : '';

await writeFile(
  REPORT_FILE,
  `## Link check ${today}\n\nChecked ${checkable.length} sites (${skippedCount} skipped via link-skip.json).\n\n` +
  list('Marked dead (moved to graveyard)', report.newlyDead) +
  list('Recovered (status back to up)', report.recovered) +
  list('Redirect to another domain, please review', report.moved) +
  list('Failing, not yet marked dead', report.failing) +
  list('Blocked the checker, no change made', report.unknown),
);

// Optional Discord alert (set DISCORD_WEBHOOK_URL secret) — only when something changed.
if (process.env.DISCORD_WEBHOOK_URL && (report.newlyDead.length || report.moved.length)) {
  const lines = [
    `Moedex link check ${today}: ${report.newlyDead.length} newly dead, ${report.moved.length} moved.`,
    ...report.newlyDead.slice(0, 15).map((x) => `- dead: ${x}`),
    ...report.moved.slice(0, 15).map((x) => `- moved: ${x}`),
  ];
  await fetch(process.env.DISCORD_WEBHOOK_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ content: lines.join('\n').slice(0, 1900) }),
  }).catch(() => {});
}

console.log(`Done: ${report.newlyDead.length} dead, ${report.recovered.length} recovered, ${report.moved.length} moved.`);
