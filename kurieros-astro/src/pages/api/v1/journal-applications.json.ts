import { detailJobs } from '../../../data/jobs';
import { isAvailableListing } from '../../../utils/listingEligibility';
import { ozonDataAttrs } from '../../../utils/ozonAttrs';

export const prerender = true;
const brandBySource = new Map([
  ['vkusvill-auto-courier', 'vkusvill'], ['vkusvill-bike-courier', 'vkusvill'],
  ['ozon-courier', 'ozon'], ['ozon-fresh-courier', 'ozon-fresh'],
]);

export function journalApplications(now: number) {
  return detailJobs.flatMap(job => {
    const brand = brandBySource.get(job.sourceSlug);
    if (!brand || !isAvailableListing(job, now)) return [];
    const form = brand === 'vkusvill' ? 'vkusvill' : 'ozon';
    if (job.applyLink !== 'lead-form:' + form) return [];
    const label = job.ozonLeadForm?.hireObjectLabel;
    return [{
      brand, form, city: job.location, slug: job.slug,
      role: [job.roleTitle || 'Курьер', label].filter(Boolean).join(' · '),
      attrs: {
        'data-apply-company': job.company,
        'data-apply-city': job.location,
        'data-apply-transport': job.transport,
        'data-apply-source-slug': job.sourceSlug,
        'data-apply-vacancy-slug': job.slug,
        ...ozonDataAttrs(job.ozonLeadForm),
      },
    }];
  });
}
export type Application = ReturnType<typeof journalApplications>[number];

export const GET = () => Response.json(journalApplications(Date.now()), {
  headers: { 'X-Robots-Tag': 'noindex', 'Cache-Control': 'public, max-age=600' },
});
