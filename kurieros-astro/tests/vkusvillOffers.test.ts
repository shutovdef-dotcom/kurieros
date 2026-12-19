import { describe, expect, it } from 'vitest';
import jobs, { detailJobs } from '../src/data/jobs';
import points from '../src/data/vkusvill-points.json';
import { vkusvillSources } from '../src/data/sources/vkusvill';
import { buildVacancyHowToSteps } from '../src/utils/vacancyHowTo';

const regions = new Map(points.map(({ city, region }) => [city, region]));

describe('ВкусВилл courier catalogue', () => {
  for (const [label, rows] of [['listing', jobs], ['detail', detailJobs]] as const) {
    it(`has exactly one car and one bicycle referral per city on ${label} pages`, () => {
      const referrals = rows.filter(job => job.applyLink === 'lead-form:vkusvill');
      expect(referrals).toHaveLength(regions.size * 2);
      expect(new Set(referrals.map(job => job.slug)).size).toBe(referrals.length);
      for (const city of regions.keys()) {
        const pair = referrals.filter(job => job.location === city);
        expect(pair.map(job => job.transport).sort(), city).toEqual(['auto', 'bicycle']);
        expect(pair.every(job => job.company === 'ВкусВилл' && job.title.includes(city))).toBe(true);
        expect(pair.every(job => job.applyFlowVerified === false && job.directApplyVerified === false)).toBe(true);
      }
    });
  }

  it('describes the referral and asks to confirm the transport without promising a shift', () => {
    for (const source of vkusvillSources) {
      expect(source.howToTemplate).toBe('vkusvill_referral');
      const job = detailJobs.find(item => item.sourceSlug === source.slug)!;
      const steps = buildVacancyHowToSteps({ job, jobCities: [job.location], template: source.howToTemplate! });
      expect(steps[1].text).toContain('по рекомендации курьера');
      expect(steps[2].text).toContain(job.transport === 'auto' ? 'на личном автомобиле' : 'на электровелосипеде');
      expect(job.transportProvision).toBe(job.transport === 'auto' ? 'own' : 'own_or_company');
      expect(job.details.age).toBe('Уточняется');
      expect(job.tags).not.toContain('18+');
    }
  });

  it('attributes the Moscow estimates by transport and keeps examples out of pay data', () => {
    for (const source of vkusvillSources) {
      expect(source.incomeCalculator?.mode).toBe('hidden');
      for (const offer of source.offers) {
        expect(offer.pay.monthly).toBeUndefined();
        const covered = ['Москва', 'Московская область'].includes(regions.get(offer.city)!);
        const auto = offer.transport === 'auto';
        expect(offer.salaryConfidence).toBe(covered && !auto ? 'official' : 'estimated');
        expect(offer.pay.perShift?.text).toBe(covered ? (auto ? 'от 8 000 ₽ в день' : 'от 6 000 ₽ в день') : undefined);
        if (covered) {
          expect(offer.pay.rate).toContain(auto ? 'Оценка действующего курьера' : 'Оценка ВкусВилла');
          if (auto) expect(offer.pay.rate).not.toContain('ВкусВилл');
        } else {
          expect(offer.pay.perOrder?.text).toBe('Оплата за заказ');
          expect(offer.pay.rate).not.toMatch(/Москва|Москвы|₽/);
        }
        expect(JSON.stringify(offer.pay)).not.toMatch(/(?:15|35|465|500)\s?000|14 часов|новогодн/);
        expect(offer.sourceUrl).toMatch(/^https:\/\/vkusvill\.ru\/job\//);
      }
    }
  });
});
