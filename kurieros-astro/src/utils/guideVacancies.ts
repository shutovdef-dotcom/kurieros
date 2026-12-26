import type { GeneratedJob } from '../data/vacancyTypes';
import { normalizeCityKey, splitLocationKeys } from './jobFilters';
import { courierSources, isAvailableListing } from './listingEligibility';
import { getVacancyDetailPath, getVacancyDetailSlug } from './vacancyUrl';

/** Publish only internal links and the fields needed to identify the card. */
export type GuideOffer = Pick<GeneratedJob, 'company' | 'sourceSlug' | 'transport' | 'companyLogo'> & {
  href: string;
  role: string;
  referral: boolean;
};

export type GuideCatalogue = Record<string, GuideOffer[]>;

/** rows are from the active listing index, detailSlugs from the /v/ route. */
export function selectGuideOffers(
  city: string,
  rows: readonly GeneratedJob[],
  detailSlugs: ReadonlySet<string>,
  now: number,
): GuideOffer[] {
  const key = normalizeCityKey(city);
  const local = rows.filter(job =>
    courierSources.has(job.sourceSlug) && splitLocationKeys(job.location).includes(key)
    && detailSlugs.has(getVacancyDetailSlug(job)) && isAvailableListing(job, now),
  );
  const featured = local.filter(job => job.applyLink === 'lead-form:vkusvill');
  const choices = featured.length ? featured : local;
  // Give each company a turn before repeating a company for another transport.
  const first = choices.filter((job, i) => choices.findIndex(item => item.company === job.company) === i);
  const selected = [...first, ...choices].filter((job, i, all) =>
    all.findIndex(item => item.company === job.company && item.transport === job.transport) === i,
  );
  return selected.slice(0, 3).map(job => ({
    company: job.company,
    companyLogo: job.companyLogo,
    sourceSlug: job.sourceSlug,
    transport: job.transport,
    href: getVacancyDetailPath(job),
    role: job.roleTitle || 'Курьер',
    referral: job.applyLink === 'lead-form:vkusvill',
  }));
}
