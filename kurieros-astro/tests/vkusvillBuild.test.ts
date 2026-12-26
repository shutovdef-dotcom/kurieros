import {existsSync, readFileSync} from 'node:fs';
import {describe, expect, it} from 'vitest';
import {detailJobs} from '../src/data/jobs';
import points from '../src/data/vkusvill-points.json';
import {byCity, groups, pointHref, street, type Point} from '../src/utils/vkusvillLocations';
import {getMetroVkusvillPoints} from '../src/utils/metroVkusvill';
import {metroStations} from '../src/utils/metroStations';
import {getVacancyCanonicalPath} from '../src/utils/vacancyUrl';
import {getCityHref} from '../src/utils/cities';

const read = (path:string) => readFileSync('dist'+path+'index.html','utf8');
const holidayExample = /до 15 000 ₽ за 14 часов|465 000 ₽|500 000 ₽ за декабрь|35 000 ₽ бонусами/;
describe.skipIf(!existsSync('dist/index.html'))('ВкусВилл • собранный сайт', () => {
  it('shows local estimates and confines the holiday example to closed, non-snippet details', () => {
    function check(path: string, city: string, transport?: string) {
      const html = read(path);
      const hero = html.match(/<header\b[^>]*data-vv-hero[^>]*>([\s\S]*?)<\/header>/)?.[1] ?? '';
      const block = html.match(/<details\b[^>]*data-vv-income[^>]*>[\s\S]*?<\/details>/)?.[0] ?? '';
      const covered = ['Москва', 'Московская область'].includes(byCity.get(city)![0].region);
      expect(holidayExample.test(html.replace(block, '')), path).toBe(false);
      expect(hero.includes('от 8 000 ₽ в день'), path).toBe(covered && transport !== 'bicycle');
      expect(hero.includes('Оценка действующего курьера'), path).toBe(covered && transport !== 'bicycle');
      expect(hero.includes('от 6 000 ₽ в день'), path).toBe(covered && transport !== 'auto');
      expect(hero.includes('Оценка ВкусВилла'), path).toBe(covered && transport !== 'auto');
      if (!covered) {
        expect(hero.includes('Оплата за заказ'), path).toBe(true);
        expect(block, path).toBe('');
        return;
      }
      expect(block, path).not.toMatch(/<details\b[^>]*\bopen\b/);
      expect(block, path).toContain('Подробные условия');
      expect(block, path).toContain('data-nosnippet');
      expect(block, path).toContain('до 15 000 ₽ за 14 часов');
      expect(block, path).toContain('гипотетический расчёт');
      expect(block, path).toContain('31 × 15 000 ₽ = 465 000 ₽');
      expect(block, path).toContain('35 000 ₽ бонусами');
      expect(block, path).toContain('не гарантированы');
    }
    for (const job of detailJobs.filter(j=>j.applyLink==='lead-form:vkusvill')) {
      check(getVacancyCanonicalPath(job), job.location, job.transport);
    }
    for (const row of points) check(pointHref(row), row.city);
    for (const group of groups) check(group.href, group.city);
    for (const path of ['/', '/companies/vkusvill/', getCityHref('Москва')]) {
      const html = read(path);
      expect(html.includes('data-vv-income') || holidayExample.test(html), path).toBe(false);
    }
  });
  it('links all public pages to their own canonical and includes them in the sitemaps', () => {
    const locs = (file:string) => Array.from(
      readFileSync('dist/'+file, 'utf8').matchAll(/<loc>([^<]+)<\/loc>/g), m=>m[1],
    );
    const files = locs('sitemap-index.xml').map(url => new URL(url).pathname.slice(1));
    const isVkusvill = (file:string) => /^sitemap-vkusvill-\d+\.xml$/.test(file);
    const urls = files.filter(isVkusvill).flatMap(locs);
    const otherUrls = new Set(files.filter(file => !isVkusvill(file)).flatMap(locs));
    const paths = [
      '/companies/vkusvill/',
      ...detailJobs.filter(j=>j.applyLink==='lead-form:vkusvill').map(getVacancyCanonicalPath),
      ...points.map(pointHref), ...groups.map(g=>g.href),
    ];
    expect(urls.sort()).toEqual(paths.map(path => 'https://kurerok.ru'+path).sort());
    expect(new Set(urls).size).toBe(paths.length);
    const company = read('/companies/vkusvill/');
    const titles = new Set<string>();
    for(const path of paths) {
      const url='https://kurerok.ru'+path;
      const html=read(path);
      expect(otherUrls.has(url), path).toBe(false);
      if (path.startsWith('/v/')) expect(company.includes('href="'+path+'"'), path).toBe(true);
      expect(html.includes('rel="canonical" href="'+url+'"'),path).toBe(true);
      expect(html.includes('name="robots" content="index, follow'),path).toBe(true);
      expect(html.includes('"@type":"JobPosting"'),path).toBe(false);
      expect(html.includes('Адреса из <a'),path).toBe(false);
      if (path.startsWith('/v/') || path.startsWith('/vkusvill/')) {
        expect(html.includes('data-vv-hero'),path).toBe(true);
        expect(html.match(/<h1\b/g)?.length,path).toBe(1);
        expect(html.includes('data-lead-form-type="vkusvill"'),path).toBe(true);
        expect(html.includes('data-vv-selected'),path).toBe(true);
        expect(html.includes('src="https://api-maps.yandex.ru/'),path).toBe(false);
        expect(html.includes('data-vv-map'),path).toBe(true);
        expect(html.includes('Кратко о вакансии'),path).toBe(false);
        if (path.startsWith('/v/')) {
          expect(html.includes('href="#vv-map"'),path).toBe(true);
          expect(html.includes('Смена автокурьера') || html.includes('Смена велокурьера'),path).toBe(true);
          expect(html.includes('переданы в Ozon только для выбранной заявки'),path).toBe(false);
        } else {
          expect(html.includes('Как проходит смена'),path).toBe(true);
          expect(html.includes('data-apply-transport="auto"'),path).toBe(true);
          expect(html.includes('data-apply-transport="bicycle"'),path).toBe(true);
        }
      }
      const title=html.match(/<title[^>]*>(.*?)<\/title>/)?.[1];
      expect(title,path).toBeTruthy();
      titles.add(title!);
    }
    expect(titles.size).toBe(paths.length);
  });
  it('keeps map pins and linked address lists in sync on both jobs, city and local pages', () => {
    function check(path: string, rows: Point[], transport?: string) {
      const html = read(path);
      expect(html.includes('aria-label="Поиск по адресам ВкусВилла"'), path).toBe(rows.length > 1);
      expect(html.includes('data-vv-view="map"') && html.includes('data-vv-view="list"'), path).toBe(true);
      const map = html.match(/<div\b[^>]*\bdata-vv-map\b[^>]*>/)?.[0] ?? '';
      expect(map, path).toContain(`data-city="${rows[0].city}"`);
      expect(map.match(/data-transport="([^"]+)"/)?.[1], path).toBe(transport);
      const pins = map.match(/data-points="([^"]+)"/)?.[1] ?? '[]';
      expect(JSON.parse(pins.replace(/&(?:quot|#34);/g, '"').replaceAll('&amp;', '&')), path)
        .toEqual(rows.map(p => [p.id, p.lat, p.lon, street(p), pointHref(p)]));
      const links = html.matchAll(/data-vv-location="([^"]+)"[^>]*>\s*<a\b[^>]*href="([^"]+)"/g);
      expect(Array.from(links, m => [m[1], m[2]]), path).toEqual(rows.map(p => [p.id, pointHref(p)]));
    }

    const jobs = detailJobs.filter(j => j.applyLink === 'lead-form:vkusvill');
    for (const [city, rows] of byCity) {
      check(getCityHref(city), rows);
      const local = jobs.filter(j => j.location === city);
      expect(local.map(j => j.transport).sort(), city).toEqual(['auto', 'bicycle']);
      for (const job of local) check(getVacancyCanonicalPath(job), rows, job.transport);
    }
    for (const group of groups) check(group.href, group.points);
    for (const station of metroStations) {
      const matches = getMetroVkusvillPoints(station);
      const html = read(station.href);
      const rows = matches.map(({point}) => point);
      expect(html.includes('data-vv-map'), station.href).toBe(rows.length > 0);
      if (!rows.length) continue;
      const map = html.match(/<div\b[^>]*\bdata-vv-map\b[^>]*>/)?.[0] ?? '';
      expect(map, station.href).toContain(`data-city="${rows[0].city}"`);
      const pins = map.match(/data-points="([^"]+)"/)?.[1] ?? '[]';
      expect(JSON.parse(pins.replace(/&(?:quot|#34);/g, '"').replaceAll('&amp;', '&')), station.href)
        .toEqual(rows.map(p => [p.id, p.lat, p.lon, street(p), pointHref(p)]));
      const links = html.matchAll(/data-metro-point="([^"]+)"[^>]*>[\s\S]*?<a\b[^>]*href="([^"]+)"/g);
      expect(Array.from(links, m => [m[1], m[2]]), station.href)
        .toEqual(rows.map(p => [p.id, pointHref(p) + '#vv-apply']));
    }
  });
  it('surfaces both local jobs first with direct map links', () => {
    for(const city of byCity.keys()) {
      const html=read(getCityHref(city));
      const first=Array.from(html.matchAll(/data-slug="([^"]+)"/g),m=>m[1]).slice(0,2);
      expect(first,city).toEqual([expect.stringMatching(/^vkusvill-auto-/),expect.stringMatching(/^vkusvill-bike-/)]);
      for (const slug of first) expect(html.includes('href="/v/'+slug+'/#vv-map"'),city).toBe(true);
    }
  });
});
