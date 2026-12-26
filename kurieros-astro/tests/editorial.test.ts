import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import { EDITORIAL_RELEASES, JOURNAL_RELEASES, parseEdition } from '../src/utils/editorial';
import { verifyEditorialEdition, verifyInlineTargets } from '../scripts/verify-editorial';
import { getNoindexCityPaths } from '../src/utils/cityListingInventory';

const released = new Set(JOURNAL_RELEASES.map(row => row.slug));
describe('Reviewed journal releases', () => {
  it('pins dated sources, body and internal cross-links to the reviewed revision', async () => {
    await verifyEditorialEdition('.', EDITORIAL_RELEASES, released);
    const row = EDITORIAL_RELEASES[0];
    await expect(verifyEditorialEdition('.', [{...row, contentSha256: '0'.repeat(64)}], released))
      .rejects.toThrow('Review the editorial changes');
  });
  it('requires real inline destinations and matches external citations to the source list', () => {
    const source = { url: 'https://example.org/help' };
    const check = (body: string) => verifyInlineTargets(body, [source], 'test');
    check('[Guide](/guide/) [Sources](#sources) [Terms](https://example.org/help)');
    for (const href of ['undefined', '', 'null', '//example.org', 'https://example.org/other']) {
      expect(() => check('[Terms](' + href + ')')).toThrow('Invalid or unlisted editorial link');
    }
  });
  it('prevents collisions, inconsistent revisions and postdated research', () => {
    const row = EDITORIAL_RELEASES[0];
    expect(() => parseEdition([row, row], [])).toThrow('Duplicate');
    expect(() => parseEdition([row], [row.slug])).toThrow('Duplicate');
    expect(() => parseEdition([{...row, sourceCheckedAt: '2099-12-01T04:30:00Z'}], [])).toThrow('Invalid');
    expect(() => parseEdition([{...row, revision: 3, modifiedAt: undefined}], [])).toThrow('Invalid');
  });
});

const read = (file: string) => readFileSync('dist/' + file, 'utf8');
describe.skipIf(!existsSync('dist/index.html'))('Journal, cities and calendar in the static build', () => {
  it('publishes the same stories in the feed, sitemap, metadata and RSS', () => {
    const feed = read('blog/index.html');
    const rss = read('blog/rss.xml');
    const map = readdirSync('dist').filter(f => f.startsWith('sitemap-blog-')).map(read).join('');
    expect(rss.match(/<item>/g)).toHaveLength(released.size);
    for (const slug of released) {
      const path = '/blog/' + slug + '/';
      const url = 'https://kurerok.ru' + path;
      const article = read(path.slice(1) + 'index.html');
      expect(feed.includes('href="' + path + '"'), path).toBe(true);
      expect(rss.includes('<link>' + url + '</link>'), path).toBe(true);
      expect(map.includes('<loc>' + url + '</loc>'), path).toBe(true);
      expect(article.includes('rel="canonical" href="' + url + '"'), path).toBe(true);
      for (const marker of ['"@type":"BlogPosting"', 'data-guide-offers', 'id="sources"', 'data-reading-body']) {
        expect(article.includes(marker), path + ' ' + marker).toBe(true);
      }
      expect(/name="robots"[^>]+noindex/.test(article), path).toBe(false);
      expect(/<a\b[^>]*\bhref="(?:undefined|null|)"/.test(article), path).toBe(false);
      for (const [, href] of article.matchAll(/<a\b[^>]*\bhref="(\/[^"?#]*)/g)) {
        const destination = 'dist' + href + (href.endsWith('/') ? 'index.html' : '');
        expect(existsSync(destination), path + ' → ' + destination).toBe(true);
      }
    }
  });
  it('keeps low-signal cities crawlable but excludes them from sitemaps', () => {
    const map = readdirSync('dist').filter(f => /^sitemap-.+\.xml$/.test(f)).map(read).join('');
    for (const path of getNoindexCityPaths()) {
      expect(map.includes('<loc>https://kurerok.ru' + path + '</loc>'), path).toBe(false);
      const html = read(path.slice(1) + 'index.html');
      expect(/name="robots"[^>]+noindex,\s*follow/.test(html), path).toBe(true);
    }
  });
  it('accounts for the working Saturday and transferred days off in 2027', () => {
    const html = read('calendar/index.html');
    for (const year of [2026, 2027]) {
      const days = [...html.matchAll(/<time\b[^>]+datetime="(\d{4}-\d{2}-\d{2})"[^>]*>/g)]
        .filter(m => m[1].startsWith(year + '-'));
      expect(new Set(days.map(m => m[1])).size).toBe(365);
      expect(days.filter(m => m[0].includes('calendar-day-rest'))).toHaveLength(118);
      expect(days.filter(m => m[0].includes('calendar-day-short'))).toHaveLength(4);
      if (year === 2027) {
        const saturday = days.find(m => m[1] === '2027-02-20')![0];
        expect(saturday).toContain('calendar-day-short');
        expect(saturday).not.toContain('calendar-day-rest');
        for (const date of ['02-22', '05-03', '05-10', '06-14', '11-05', '12-31']) {
          expect(days.find(m => m[1] === '2027-' + date)![0]).toContain('calendar-day-rest');
        }
      }
    }
  });
});
