import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { setTimeout as wait } from 'node:timers/promises';
import { detailJobs } from '../src/data/jobs';
import { getVacancyCanonicalPath } from '../src/utils/vacancyUrl';
import { byCity, groups, pointHref } from '../src/utils/vkusvillLocations';
import { googlePageState, yandexSearchableUrls } from '../src/utils/vkusvillIndexReport';

const { values } = parseArgs({ options: {
  google: { type: 'boolean' },
  yandex: { type: 'string' },
} });
const site = 'https://kurerok.ru';
const expected = [
  '/companies/vkusvill/',
  ...detailJobs.filter(j => j.applyLink === 'lead-form:vkusvill').map(getVacancyCanonicalPath),
  ...Array.from(byCity.values()).flatMap(rows => rows.map(pointHref)),
  ...groups.map(g => g.href),
].map(path => site + path);
if (new Set(expected).size !== expected.length) throw Error('Duplicate VkusVill paths');

async function readSitemap(url: string) {
  const res = await fetch(url, { signal: AbortSignal.timeout(20000), redirect: 'error' });
  if (!res.ok) throw Error(`Sitemap HTTP ${res.status}`);
  const xml = await res.text();
  const locs = Array.from(xml.matchAll(/<loc>([^<]+)<\/loc>/g), m => m[1]);
  if (!locs.length) throw Error('Empty or invalid sitemap');
  return locs;
}

const index = await readSitemap(site + '/sitemap-index.xml');
const files = index.filter(url => /^https:\/\/kurerok\.ru\/sitemap-vkusvill-\d+\.xml$/.test(url));
const published = (await Promise.all(files.map(readSitemap))).flat();
const inSitemap = new Set(published);
const searchable = values.yandex ? yandexSearchableUrls(await readFile(values.yandex, 'utf8')) : null;
const rows = expected.map(url => ({
  url,
  inSitemap: inSitemap.has(url),
  google: 'unknown',
  yandex: searchable?.has(url) ? 'searchable' : 'unknown',
  lastCrawlTime: '',
}));

// Inspect only URLs from the local inventory that have actually been published.
// URL Inspection reads the index. It does not submit pages or request crawling.
let inspectionError = '';
if (values.google && rows.some(r => r.inSitemap)) {
  const token = process.env.GOOGLE_SEARCH_CONSOLE_ACCESS_TOKEN;
  if (!token) throw Error('Google Search Console authorization required');
  for (const row of rows) {
    if (!row.inSitemap) continue;
    try {
      const res = await fetch('https://searchconsole.googleapis.com/v1/urlInspection/index:inspect', {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(15000),
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ siteUrl: site + '/', inspectionUrl: row.url }),
      });
      if (!res.ok) {
        inspectionError = 'HTTP ' + res.status;
        break;
      }
      const status = (await res.json()).inspectionResult?.indexStatusResult;
      row.google = googlePageState(row.url, status);
      row.lastCrawlTime = status?.lastCrawlTime ?? '';
    } catch {
      inspectionError = 'Inspection unavailable';
      break;
    }
    await wait(200);
  }
}
const checkedAt = new Date().toISOString();
const summary = {
  checkedAt, expected: rows.length, foundInSitemap: rows.filter(r => r.inSitemap).length,
  totalInSitemap: published.length, googleConfirmed: rows.filter(r => r.google === 'indexed').length,
  googleUnknown: rows.filter(r => r.google === 'unknown').length, inspectionError,
  yandexConfirmed: rows.filter(r => r.yandex === 'searchable').length,
  yandexUnknown: rows.filter(r => r.yandex === 'unknown').length,
};
const dir = 'output/vkusvill-index';
await mkdir(dir, { recursive: true });
await writeFile(`${dir}/${checkedAt.replaceAll(':', '-')}.json`, JSON.stringify({ summary, rows }, null, 2));
console.log(summary);
if (inspectionError || rows.some(r => !r.inSitemap) || published.length !== expected.length) process.exitCode = 1;
