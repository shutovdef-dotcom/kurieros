import { describe, expect, it } from 'vitest';
import { buildJobsFromVacancies, detailJobs } from '../src/data/jobs';
import { mtsBankSource } from '../src/data/sources/mts-bank';
import { resolveJobPostingRollout } from '../src/data/jobPostingEligibilityPolicy';
import { resolveVerifiedJobPostingEvidence } from '../src/data/jobPostingVerifiedCohort';
import { getVacancyIndexability } from '../src/utils/vacancyIndexability';
import { retiredVacancyRoutes } from '../src/data/retiredVacancyRoutes';

const asRollout = (job: (typeof detailJobs)[number]) => {
  const verifiedEvidence = resolveVerifiedJobPostingEvidence({
    isActive: true,
    roleTitle: job.roleTitle,
    sourceSlug: job.sourceSlug,
    sourceUrl: job.sourceUrl,
    postedAt: job.postedAt,
    validThrough: job.validThrough,
    sourceCheckedAt: job.sourceCheckedAt,
    updatedAt: job.updatedAt,
    applyLink: job.applyLink,
    applyVerifiedAt: job.applyVerifiedAt,
    applyFlowVerified: job.applyFlowVerified,
    salaryConfidence: job.salaryConfidence,
  });
  const rollout = resolveJobPostingRollout({
    path: `/v/${job.slug}/`,
    evidence: verifiedEvidence.evidence,
    now: new Date('2026-07-24T07:00:00.000Z'),
  });
  return { verifiedEvidence, rollout };
};

describe('all-active JobPosting vacancy policy', () => {
  it('opens active indexable vacancies except unconfirmed referral points for JobPosting', () => {
    const eligibleJobs = detailJobs.filter((job) => asRollout(job).rollout.emit);
    const indexableSlugs = detailJobs
      .filter((job) => getVacancyIndexability(job).indexable && job.applyLink !== 'lead-form:vkusvill')
      .map((job) => job.slug)
      .sort();

    expect(eligibleJobs.map((job) => job.slug).sort()).toEqual(indexableSlugs);
    expect(new Set(eligibleJobs.map((job) => job.slug)).size).toBe(eligibleJobs.length);
  });

  it('hydrates datePosted from updatedAt when the source row has no original postedAt', () => {
    const job = detailJobs.find((item) => !item.postedAt && item.updatedAt && item.sourceUrl && item.roleTitle);
    expect(job).toBeDefined();

    const { verifiedEvidence, rollout } = asRollout(job!);

    expect(verifiedEvidence.mode).toBe('all_active_vacancies');
    expect(verifiedEvidence.evidence.postedAt).toBe(new Date(job!.updatedAt!).toISOString());
    expect(rollout.emit).toBe(true);
  });

  it.each([
    ['x5_partner_link_disabled', 179],
    ['voxys_partner_offer_paused', 15],
    ['partner_form_unavailable', 394],
  ] as const)('blocks retired routes from JobPosting for %s', (reason, count) => {
    const retired = retiredVacancyRoutes.filter((route) => route.reason === reason);
    const activeSlugs = new Set(detailJobs.map((job) => job.slug));
    expect(retired).toHaveLength(count);

    for (const route of retired) {
      expect(activeSlugs.has(route.slug), route.slug).toBe(false);
      const decision = resolveJobPostingRollout({
        path: `/v/${route.slug}/`,
        evidence: {
          isActive: false,
          roleTitle: route.sourceSlug,
          sourceUrl: `https://partner.example/vacancies/${route.slug}`,
          postedAt: '2026-06-30T00:00:00.000Z',
          sourceCheckedAt: '2026-06-30',
          applyVerifiedAt: '2026-06-30',
          applyFlowVerified: true,
          salaryConfidence: 'partner',
        },
        now: new Date('2026-07-24T07:00:00.000Z'),
      });

      expect(decision, route.slug).toMatchObject({
        emit: false,
        mode: 'blocked',
        reasons: ['inactive'],
      });
    }
  });

  it('allows estimated salaries on active rows while keeping MTS out of the public catalogue', () => {
    // Preserve the estimate rule in isolation, independent of the current MTS pause.
    const [mtsJob] = buildJobsFromVacancies([mtsBankSource], 'ru', { surface: 'detail' });
    expect(detailJobs.some((job) => job.sourceSlug === mtsBankSource.slug)).toBe(false);
    const ozonJob = detailJobs.find((job) => job.sourceSlug === 'ozon-courier');
    expect(mtsJob).toBeDefined();
    expect(ozonJob).toBeDefined();

    expect(asRollout(mtsJob!).verifiedEvidence).toMatchObject({
      eligible: true,
      mode: 'all_active_vacancies',
      reasons: [],
    });
    expect(asRollout(ozonJob!).verifiedEvidence).toMatchObject({
      eligible: true,
      mode: 'all_active_vacancies',
      reasons: [],
    });
    expect(mtsJob!.salaryConfidence).toBe('estimated');
    expect(ozonJob!.applyLink).toBe('lead-form:ozon');
    expect(ozonJob!.salaryConfidence).toBe('estimated');
  });
});
