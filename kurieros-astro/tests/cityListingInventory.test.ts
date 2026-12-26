import { describe, expect, it } from 'vitest';
import { detailJobs } from '../src/data/jobs';
import evidence from '../src/data/citySearchEvidence.json';
import { citiesFromJobs } from '../src/utils/citiesIndex';
import {
  buildCityInventory, getCityInventory, getNoindexCityPaths, shouldNoindexCity,
} from '../src/utils/cityListingInventory';
import { buildCityContent, cityMonthlyCeiling, cityRateInputs } from '../src/utils/cityListingContent';
import { getCitySeoCluster } from '../src/utils/citySeoClusters';
import { getVacancyDetailPath, getVacancyDetailSlug } from '../src/utils/vacancyUrl';
import { getJobsForListingSlug, LISTING_BATCH_SIZE } from '../src/utils/listingBatches';
import { getEmptyListingUrls } from '../src/utils/listingSlugs';
import { selectGuideOffers } from '../src/utils/guideVacancies';
import { getCityJobsFromMap } from '../src/utils/jobFilters';
import { jobsByCity } from '../src/utils/jobsByCityIndex';

const content = (slug: string) => buildCityContent(
  citiesFromJobs.find(city => city.slug === slug)!, getCityInventory(slug), getCitySeoCluster(slug),
);

describe('city listings', () => {
  it('uses the reviewed city names in location phrases', () => {
    const forms = new Map(citiesFromJobs.map(city => [city.name, city.prep]));
    for (const [city, prep] of Object.entries({
      'Нижний Тагил': 'в Нижнем Тагиле', Симферополь: 'в Симферополе',
      Орёл: 'в Орле', Елец: 'в Ельце', 'Улан-Удэ': 'в Улан-Удэ',
      'Комсомольск-на-Амуре': 'в Комсомольске-на-Амуре', Березники: 'в Березниках',
    })) expect(forms.get(city), city).toBe(prep);
    for (const prep of forms.values()) expect(prep).not.toMatch(/(?:йе|эе|еце)$/u);
  });

  it('uses the same local couriers for the guide, SSR grid, count, schema and lazy-loaded cards', () => {
    const routes = new Set(detailJobs.map(job => job.slug));
    for (const { name, slug } of citiesFromJobs) {
      const inventory = getCityInventory(slug);
      const { couriers, jobs, bank, other, headings } = inventory;
      const title = content(slug);
      const guide = selectGuideOffers(name, getCityJobsFromMap(jobsByCity, name), routes, Date.now());
      expect(Boolean(guide.length), slug).toBe(Boolean(couriers.length));
      expect(getJobsForListingSlug('rabota-kurerom-' + slug), slug).toBe(jobs);
      expect(jobs.map(getVacancyDetailPath)).toEqual([...couriers, ...bank, ...other].map(getVacancyDetailPath));
      expect(new Set(jobs.map(getVacancyDetailPath)).size).toBe(jobs.length);
      expect(Object.keys(headings).every(idx => Number(idx) < LISTING_BATCH_SIZE)).toBe(true);
      if (couriers.length) {
        expect(title.primary).toBe(couriers);
        expect(title.intro).toMatch(new RegExp('^' + couriers.length + ' ваканс'));
        expect(title.description).toContain(title.intro);
      } else {
        expect(title.h1 + title.title, slug).not.toMatch(/курьером|₽/i);
        expect(title.description).toContain('Курьерских вакансий в каталоге пока нет');
      }
    }
  });

  it('distinguishes representatives, warehouses, other roles and ordinary courier work', () => {
    expect(content('znamensk').h1).toContain('представителем банка в Знаменске');
    expect(content('znamensk').primary).toBe(getCityInventory('znamensk').bank);
    expect(content('horugvino').h1).toContain('складе Ozon');
    expect(content('horugvino').primary.every(job => job.sourceSlug.startsWith('ozon-'))).toBe(true);
    expect(content('drezna').description).toContain('клинер');
    expect(content('moskva').primary[0].company).toBe('ВкусВилл');
    expect(content('moskva').primary.length).toBeLessThan(getCityInventory('moskva').jobs.length);
    expect(content('moskva').description).toContain('уточните');
  });

  it('rejects expired, unverified, mislocated, duplicated and unroutable entries', () => {
    const job = getCityInventory('moskva').couriers.find(row => row.sourceSlug === 'kuper-auto-courier')!;
    const routes = new Set([getVacancyDetailSlug(job)]);
    const now = Date.parse('2026-12-24T05:30:00Z');
    expect(buildCityInventory('Москва', [
      { ...job, validThrough: '2026-12-23' }, { ...job, applyFlowVerified: false },
      { ...job, location: 'Казань' }, { ...job, applyLink: '' },
    ], routes, now).jobs).toEqual([]);
    expect(buildCityInventory('Москва', [job], new Set(), now).jobs).toEqual([]);
    expect(buildCityInventory('Москва', [job, job], routes, now).couriers).toEqual([job]);
    expect(buildCityInventory('Москва', [{ ...job, location: 'Вся Россия' }], routes, now).couriers).toEqual([]);
  });

  it('keeps daily, per-order and other-role compensation out of courier monthly figures', () => {
    const vv = getCityInventory('andreevka-moskovskaya-oblast').couriers;
    expect(cityMonthlyCeiling(vv)).toEqual(0);
    expect(cityRateInputs(vv, 'Москва').cityRates).toBeNull();
    const job = getCityInventory('moskva').couriers.find(row => row.sourceSlug === 'kuper-auto-courier')!;
    expect(cityMonthlyCeiling(['до 2 000 ₽/мес', 'от 400 000 ₽/мес', 'до 7 500 ₽/день']
      .map(salary => ({ ...job, salary })))).toBe(2000);
    expect(cityRateInputs([job], 'Москва').cityRates?.footBike).toBeUndefined();
  });

  it('requires explicit no-signal evidence and keeps protected, unknown, bank and logistics pages open', () => {
    const rows = getCityInventory('drezna').jobs;
    const none = { protectedSlugs: [], verifiedNoSignalSlugs: [] };
    const verified = { ...none, verifiedNoSignalSlugs: ['drezna', 'horugvino'] };
    expect(shouldNoindexCity('drezna', rows, none)).toBe(false);
    expect(shouldNoindexCity('drezna', rows, verified)).toBe(true);
    expect(shouldNoindexCity('drezna', rows, { ...verified, protectedSlugs: ['drezna'] })).toBe(false);
    expect(shouldNoindexCity('horugvino', [], verified)).toBe(false);
    for (const job of [getCityInventory('abaza').bank[0], content('horugvino').primary[0], content('moskva').primary[0]]) {
      expect(shouldNoindexCity('drezna', [...rows, job], verified)).toBe(false);
    }
  });

  it('matches robots decisions and sitemap exclusions without losing any protected city', () => {
    const paths = getNoindexCityPaths();
    const sitemap = getEmptyListingUrls('https://kurerok.ru');
    expect(paths.size).toBeGreaterThan(0);
    for (const { slug } of citiesFromJobs) {
      const path = '/rabota-kurerom-' + slug + '/';
      expect(paths.has(path)).toBe(getCityInventory(slug).noindex);
      expect(sitemap.has('https://kurerok.ru' + path)).toBe(paths.has(path));
      if (paths.has(path)) {
        expect(evidence.verifiedNoSignalSlugs).toContain(slug);
        expect(evidence.protectedSlugs).not.toContain(slug);
      }
    }
  });
});
