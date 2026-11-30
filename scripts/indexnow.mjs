// Tells Bing, Yandex, Naver, Seznam and Yep (IndexNow) which pages changed. Google does not take part.
// Run it only AFTER the owner has pushed gh-pages and the new build is live.
//
//   node scripts/indexnow.mjs                 pages whose sitemap date is today (India time)
//   node scripts/indexnow.mjs --since 2026-11-28   pages whose sitemap date is on or after that day
//   node scripts/indexnow.mjs --all           every page in the sitemap (use once, for the first run)
//   node scripts/indexnow.mjs /faq/ /about/   these pages only (can be combined with the options above)
//   add --dry-run to print the list without sending anything
//
// The key is public by design (it is served at the site root); it is not a secret.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const repo = new URL('../', import.meta.url).pathname;
const host = 'srisaidurgaastrologer.com';
const site = `https://${host}`;
const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const all = args.includes('--all');
const sinceIdx = args.indexOf('--since');
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
const since = sinceIdx >= 0 ? args[sinceIdx + 1] : today;
if (!/^\d{4}-\d{2}-\d{2}$/.test(since)) throw new Error(`--since needs a date like 2026-11-30, got "${since}"`);
const explicit = args.filter((a, i) => a.startsWith('/') || a.startsWith('http')).filter((a, i, arr) => arr.indexOf(a) === i);

const keyFile = readdirSync(join(repo, 'public')).find((f) => /^[0-9a-f]{32}\.txt$/.test(f));
if (!keyFile) throw new Error('No IndexNow key file (32 hex characters + .txt) in public/');
const key = keyFile.replace('.txt', '');

const dates = JSON.parse(readFileSync(join(repo, 'src/data/sitemap-lastmod.json'), 'utf8'));
const paths = new Set(explicit.map((u) => u.replace(site, '')));
if (all) Object.keys(dates).forEach((p) => paths.add(p));
else if (!explicit.length || sinceIdx >= 0) {
  for (const [p, v] of Object.entries(dates)) if (v.date >= since) paths.add(p);
}
const urlList = [...paths].sort().map((p) => `${site}${p}`);

if (!urlList.length) { console.log(`indexnow: nothing to send (no page dated ${since} or later).`); process.exit(0); }
console.log(`indexnow: ${urlList.length} URL(s)`);
urlList.forEach((u) => console.log(`  ${u}`));
if (dryRun) { console.log('indexnow: dry run, nothing sent.'); process.exit(0); }

// The key file must be live first, or the engines answer 403.
const live = await fetch(`${site}/${keyFile}?v=${Date.now()}`);
const liveText = live.ok ? (await live.text()).trim() : '';
if (liveText !== key) {
  console.error(`indexnow: the key file is not live yet (${site}/${keyFile} gave HTTP ${live.status}). Push gh-pages, wait a minute, try again.`);
  process.exit(1);
}

const res = await fetch('https://api.indexnow.org/indexnow', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json; charset=utf-8' },
  body: JSON.stringify({ host, key, keyLocation: `${site}/${keyFile}`, urlList }),
});
const meaning = { 200: 'accepted', 202: 'accepted, key check pending', 400: 'bad request', 403: 'key not valid', 422: 'URL not on this host', 429: 'too many requests, try tomorrow' };
console.log(`indexnow: HTTP ${res.status} ${meaning[res.status] ?? ''}`);
if (res.status >= 300) process.exit(1);
