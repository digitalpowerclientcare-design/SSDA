// Writes a true per-page <lastmod> into dist/sitemap-0.xml after the build.
//
// How the date is chosen for each URL in the sitemap:
// 1. src/data/sitemap-lastmod.json keeps, per URL, the date and a hash of what a reader and Google see:
//    the <title>, the meta description and the <main> content of the built page (header, footer and JSON-LD
//    are left out, so a phone or hours change in the footer does not mark every page as changed).
// 2. If the hash is unchanged, the stored date is kept.
// 3. If the hash changed, the date becomes today (India time).
// 4. A URL that is not in the file yet gets its date from git: the later of the last commit to the page's
//    source file and the last commit to its entry in src/data/seo.ts. Uncommitted edits count as today.
// The JSON file is committed on main with each deploy, so the dates carry over from build to build.
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

const repo = new URL('../', import.meta.url).pathname;
const dist = join(repo, 'dist');
const site = 'https://srisaidurgaastrologer.com';
const manifestPath = join(repo, 'src/data/sitemap-lastmod.json');
const sitemapPath = join(dist, 'sitemap-0.xml');

const istDate = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(d);
const today = istDate(new Date());
const git = (...args) => execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8' });

const manifest = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, 'utf8')) : {};

// Source files that hold a page's main content.
function sourcesFor(path) {
  const direct = path === '/' ? 'src/pages/index.astro' : `src/pages${path}index.astro`;
  if (existsSync(join(repo, direct))) return [direct];
  const post = path.match(/^\/blog\/([^/]+)\/$/);
  if (post) {
    const dir = 'src/content/blog';
    const file = readdirSync(join(repo, dir)).find((f) => readFileSync(join(repo, dir, f), 'utf8').includes(`slug: ${post[1]}\n`));
    return file ? [`${dir}/${file}`] : [];
  }
  const m = path.match(/^\/services\/[^/]+\/$/);
  if (m) return ['src/pages/services/[slug].astro', 'src/data/serviceContent.ts'];
  return [];
}

function fileDate(file) {
  if (git('status', '--porcelain', '--', file).trim()) return today; // edited, not committed yet
  const d = git('log', '-1', '--format=%ct', '--', file).trim();
  return d ? istDate(new Date(Number(d) * 1000)) : today;
}

// Latest commit date of the lines that make up this page's entry in seo.ts.
const seoLines = readFileSync(join(repo, 'src/data/seo.ts'), 'utf8').split('\n');
function seoEntryDate(path) {
  const start = seoLines.findIndex((l) => l.trim().startsWith(`'${path}':`));
  if (start < 0) return null;
  let end = start;
  while (end < seoLines.length - 1 && !/^\s*},\s*$/.test(seoLines[end])) end++;
  const out = git('blame', '--line-porcelain', '-L', `${start + 1},${end + 1}`, '--', 'src/data/seo.ts');
  const times = [...out.matchAll(/^committer-time (\d+)$/gm)].map((x) => Number(x[1]));
  return times.length ? istDate(new Date(Math.max(...times) * 1000)) : null;
}

function seedDate(path) {
  const dates = [...sourcesFor(path).map(fileDate), seoEntryDate(path)].filter(Boolean);
  return dates.length ? dates.sort().at(-1) : today;
}

function contentHash(path) {
  const html = readFileSync(join(dist, path, 'index.html'), 'utf8');
  const title = html.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? '';
  const desc = html.match(/<meta name="description" content="([^"]*)"/)?.[1] ?? '';
  const main = html.match(/<main[\s\S]*?<\/main>/)?.[0] ?? html;
  return createHash('sha256').update(`${title}\n${desc}\n${main}`).digest('hex').slice(0, 16);
}

let xml = readFileSync(sitemapPath, 'utf8');
const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
const next = {};
const changed = [];
for (const url of urls) {
  const path = url.replace(site, '') || '/';
  const hash = contentHash(path);
  const prev = manifest[path];
  let date;
  if (!prev) date = seedDate(path);
  else if (prev.hash === hash) date = prev.date;
  else { date = today; changed.push(path); }
  next[path] = { date, hash };
  xml = xml.replace(`<loc>${url}</loc>`, `<loc>${url}</loc><lastmod>${date}</lastmod>`);
}

// Keep the file sorted so its diff shows only real changes.
const sorted = Object.fromEntries(Object.keys(next).sort().map((k) => [k, next[k]]));
writeFileSync(manifestPath, JSON.stringify(sorted, null, 2) + '\n');
writeFileSync(sitemapPath, xml);
const seeded = urls.length - Object.keys(manifest).filter((k) => next[k]).length;
console.log(`sitemap-lastmod: ${urls.length} URLs, ${changed.length} changed today, ${seeded} new to the date file`);
if (changed.length) console.log(`  changed: ${changed.join(' ')}`);
