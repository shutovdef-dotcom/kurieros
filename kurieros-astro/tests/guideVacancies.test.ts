import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import jobs, { detailJobs } from '../src/data/jobs';
import { GET } from '../src/pages/api/v1/guide-offers.json';
import { selectGuideOffers, type GuideCatalogue } from '../src/utils/guideVacancies';
import { getVacancyDetailSlug } from '../src/utils/vacancyUrl';

const now = Date.parse('2026-12-21T09:00:00Z');
const sample = (source: string) => jobs.find(job => job.sourceSlug === source && job.location === 'Москва')!;
const auto = sample('vkusvill-auto-courier');
const bike = sample('vkusvill-bike-courier');
const alternative = sample('kuper-foot-courier');
const routes = new Set(detailJobs.map(job => job.slug));

describe('guide vacancy selection', () => {
  it('only shows the available VkusVill formats when there is a local referral', () => {
    const offers = selectGuideOffers('Москва', [alternative, auto, bike, auto], routes, now);
    expect(offers.map(offer => offer.transport)).toEqual(['auto', 'bicycle']);
    expect(offers.every(offer => offer.referral)).toBe(true);
    expect(selectGuideOffers('Москва', [alternative, bike], routes, now)).toHaveLength(1);
  });

  it('skips missing detail routes, unavailable applications and expired offers', () => {
    expect(selectGuideOffers('Москва', [auto, alternative],
      new Set([getVacancyDetailSlug(alternative)]), now).map(item => item.company)).toEqual([alternative.company]);
    expect(selectGuideOffers('Москва', [
      { ...alternative, applyLink: '#' },
      { ...alternative, applyFlowVerified: false },
      { ...alternative, validThrough: '2026-12-20' },
      { ...alternative, validThrough: 'invalid' },
      { ...alternative, applyLink: 'lead-form:ozon' },
      { ...alternative, transport: 'auto', applyLink: 'lead-form:vkusvill' },
    ], routes, now)).toEqual([]);
    expect(selectGuideOffers('Москва', [{ ...alternative, validThrough: '2026-12-21' }], routes, now)).toHaveLength(1);
  });

  it('does not substitute a different city, a nationwide listing or an unrelated role', () => {
    const otherRoles = jobs.filter(job => ['tbank-representative', 'kuper-order-picker'].includes(job.sourceSlug));
    expect(selectGuideOffers('Москва', otherRoles, routes, now)).toEqual([]);
    expect(selectGuideOffers('Дно', [auto, { ...bike, location: 'Видное' },
      { ...alternative, location: 'Вся Россия' }], routes, now)).toEqual([]);
    expect(selectGuideOffers('Королев', [{ ...alternative, location: 'Мытищи, Королёв' }], routes, now)).toHaveLength(1);
  });

  it('ships only internal links and public card data, with city-specific alternatives', async () => {
    const text = await GET().text();
    const data: GuideCatalogue = JSON.parse(text);
    expect(data['Москва'].map(card => card.company)).toEqual(['ВкусВилл', 'ВкусВилл']);
    expect(new Set(data['Омск'].map(card => card.company))).toEqual(new Set(['Яндекс Еда', 'Купер (ex. СберМаркет)', 'Самокат']));
    expect(data['Абаза']).toEqual([]);
    expect(text).not.toMatch(/https?:|applyLink|lead-form:|pointId|hireObjectUUID/);
    const all = Object.values(data).flat();
    expect(all.every(offer => /^\/v\/[a-z\d-]+\/$/.test(offer.href)
      && routes.has(offer.href.split('/')[2]) && offer.companyLogo.startsWith('/logos/'))).toBe(true);
    expect(Object.values(data).every(offers => offers.length <= 3
      && offers.every(item => item.referral === offers[0].referral))).toBe(true);
    expect(gzipSync(text).byteLength).toBeLessThan(30_000);
  });
});
