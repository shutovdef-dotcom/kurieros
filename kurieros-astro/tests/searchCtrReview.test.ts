import { describe, expect, it } from 'vitest';
import { detailJobs } from '../src/data/jobs';
import reviewPaths from '../src/data/searchCtrReview.json';
import baseline from '../src/data/seoExpandedTitleBaseline.json';
import { getVacancyTitleOverride } from '../src/data/seoExperimentCohorts';
import { vacancySources } from '../src/data/vacancies';
import { getVacancyCanonicalPath } from '../src/utils/vacancyUrl';
import { reviewedSearchSnippet, isFreshCourier } from '../src/utils/searchCtr';
import { presentFreshCourier } from '../src/utils/freshCourierPresentation';

const byPath = new Map(detailJobs.map(job => [getVacancyCanonicalPath(job), job]));
const active = reviewPaths.flatMap(path => byPath.has(path) ? [byPath.get(path)!] : []);
const fresh = detailJobs.filter(isFreshCourier);
const now = Date.parse('2026-12-26T08:00:00+03:00');
const snippet = (job: (typeof detailJobs)[number]) => {
  const source = vacancySources.find(row => row.id === job.sourceId);
  const available = source?.offers.some(offer => offer.isActive && offer.city === job.location
    && offer.transport === job.transport) === true;
  return reviewedSearchSnippet(job, available, now);
};

describe('reviewed search snippets', () => {
  it('keeps the fixed sample separate from paused pages and unrelated traffic', () => {
    expect(reviewPaths).toHaveLength(38);
    expect(new Set(reviewPaths).size).toBe(38);
    expect(reviewPaths.filter(path => path.startsWith('/v/'))).toHaveLength(32);
    expect(active).toHaveLength(31);
    expect(byPath.has('/v/tbank-outbound-b2b-operator-vladimir-remote/')).toBe(false);
    expect(active.filter(job => !getVacancyTitleOverride(job.slug))).toHaveLength(9);
    expect(active.filter(job => !!snippet(job))).toHaveLength(16);
    const other = detailJobs.filter(job => !isFreshCourier(job) && !reviewPaths.includes(getVacancyCanonicalPath(job)));
    expect(other.filter(job => reviewedSearchSnippet(job, true, now))).toHaveLength(0);
  });

  it('never replaces a frozen title, including Samokat and Ozon fresh', () => {
    expect(baseline.cohorts).toHaveLength(691);
    for (const row of baseline.cohorts) {
      expect(getVacancyTitleOverride(row.slug)).toBe(row.title);
      const job = byPath.get(row.path);
      if (job) expect(snippet(job)?.title ?? getVacancyTitleOverride(job.slug)).toBe(row.title);
    }
    expect(fresh.filter(job => snippet(job)?.exception === 'fresh-clarification')).toHaveLength(30);
    expect(active.filter(job => snippet(job)?.exception === 'samokat-description')).toHaveLength(5);
  });

  it('requires an active, routable offer and avoids unsupported pay and availability claims', () => {
    const sample = active.find(job => job.sourceSlug === 'samokat-courier' && !getVacancyTitleOverride(job.slug))!;
    expect(reviewedSearchSnippet(sample, false, now)).toBeUndefined();
    expect(reviewedSearchSnippet({ ...sample, validThrough: '2026-12-25' }, true, now)).toBeUndefined();
    expect(reviewedSearchSnippet({ ...sample, applyFlowVerified: false }, true, now)).toBeUndefined();
    expect(reviewedSearchSnippet({ ...sample, applyLink: '#' }, true, now)).toBeUndefined();
    expect(reviewedSearchSnippet({ ...fresh[0], ozonLeadForm: undefined }, true, now)).toBeUndefined();
    for (const job of [...active, ...fresh]) {
      const row = snippet(job);
      if (!row) continue;
      expect(row.title).toContain(job.location);
      expect(row.description).toContain(job.location);
      expect(row.description).not.toMatch(/₽|₸|₽\/мес|гарант|сразу|за час|пеший курьер Ozon/i);
      expect(row.description.length).toBeLessThanOrEqual(170);
      if (!getVacancyTitleOverride(job.slug)) {
        expect(row.title.length).toBeLessThanOrEqual(70);
        expect(row.title).not.toMatch(/₽|₸|пеший курьер Ozon/i);
      }
      if (job.sourceSlug === 'samokat-courier') {
        expect(row.description).toContain('тайм-слоты');
        expect(row.description).not.toMatch(/ваканси|зарплат|смен[аыу]|трудоустро|стажировк|работ[аыу]/iu);
      }
    }
  });

  it('separates an unverified mode of travel from the referral payload for every Fresh city', () => {
    expect(fresh).toHaveLength(39);
    for (const job of fresh) {
      const presented = presentFreshCourier(job);
      expect(presented.id).toBe(job.id);
      expect(presented.slug).toBe(job.slug);
      expect(presented.transport).toBe(job.transport);
      expect(presented.ozonLeadForm).toBe(job.ozonLeadForm);
      expect(presented.ozonLeadForm).toMatchObject({ customer: 'express', vacancy: 'courier' });
      expect(presented.description).toContain('Пешая доставка для этой точки не подтверждена');
      expect(presented.labels).not.toContain('Пеший');
      expect(snippet(job)?.description).toContain('формат доставки');
      expect(presented.salaryConfidence).toBe('estimated');
    }
    expect(presentFreshCourier(active[0])).toBe(active[0]);
  });
});
