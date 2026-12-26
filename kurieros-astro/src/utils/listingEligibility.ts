import type { GeneratedJob } from '../data/vacancyTypes';
import { isExternalApplyLink } from './applyRoute';
import { getLeadFormEligibility } from './leadFormEligibility';

export const courierSources: ReadonlySet<string> = new Set([
  'vkusvill-auto-courier', 'vkusvill-bike-courier',
  'yandex-eda-courier', 'kuper-foot-courier', 'kuper-bike-courier', 'kuper-auto-courier',
  'samokat-courier', 'ozon-courier', 'ozon-fresh-courier',
  'yandex-go-courier-belarus', 'yandex-go-courier-kazakhstan',
  'yandex-go-courier-kyrgyzstan', 'yandex-go-courier-uzbekistan',
]);

export function isAvailableListing(job: GeneratedJob, now: number): boolean {
  if (job.validThrough) {
    const deadline = /^\d{4}-\d{2}-\d{2}$/.test(job.validThrough)
      ? job.validThrough + 'T23:59:59.999+03:00'
      : job.validThrough;
    if (!(Date.parse(deadline) >= now)) return false;
  }
  // The referral form records a preferred point. It cannot confirm hiring.
  if (job.sourceSlug.startsWith('vkusvill-') || job.applyLink === 'lead-form:vkusvill') {
    return job.applyLink === 'lead-form:vkusvill' && job.sourceSlug.startsWith('vkusvill-')
      && getLeadFormEligibility(job).eligible;
  }
  if (job.applyFlowVerified === false) return false;
  return isExternalApplyLink(job.applyLink) || getLeadFormEligibility(job).eligible;
}
