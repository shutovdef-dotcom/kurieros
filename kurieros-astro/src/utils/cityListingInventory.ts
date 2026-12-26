import { detailJobs } from '../data/jobs';
import type { GeneratedJob } from '../data/vacancyTypes';
import evidence from '../data/citySearchEvidence.json';
import { citiesFromJobs } from './citiesIndex';
import { getCitySeoCluster } from './citySeoClusters';
import { getCityJobsFromMap, normalizeCityKey, splitLocationKeys } from './jobFilters';
import { jobsByCity } from './jobsByCityIndex';
import { courierSources, isAvailableListing } from './listingEligibility';
import { getVacancyDetailPath, getVacancyDetailSlug } from './vacancyUrl';

const bankSources = new Set(['alfa-bank-representative', 'efin-bank-representative', 'tbank-representative']);
// A new role stays indexable until it has been classified. In particular, keep
// warehouse and logistics pages, even if they do not have a courier opening.
const unrelatedSources = new Set([
  'tetrika-english-teacher', 'tetrika-physics-teacher', 'tetrika-russian-teacher', 'tetrika-math-teacher',
  'qlean-cleaner', 'domovenok-window-cleaner', 'ruki-door-installer', 'ruki-kitchen-assembler',
]);

export function buildCityInventory(
  city: string, rows: readonly GeneratedJob[], routes: ReadonlySet<string>, now: number,
) {
  const key = normalizeCityKey(city);
  const couriers: GeneratedJob[] = [];
  const bank: GeneratedJob[] = [];
  const other: GeneratedJob[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    const href = getVacancyDetailPath(row);
    if (seen.has(href) || !routes.has(getVacancyDetailSlug(row)) || !isAvailableListing(row, now)) continue;
    const locations = splitLocationKeys(row.location);
    const local = locations.includes(key);
    if (!local && !locations.includes('вся россия')) continue;
    seen.add(href);
    if (local && courierSources.has(row.sourceSlug)) couriers.push(row);
    else if (local && bankSources.has(row.sourceSlug)) bank.push(row);
    else other.push(row);
  }

  const jobs = [...couriers, ...bank, ...other];
  const headings: Record<number, string> = {};
  if (couriers.length) headings[0] = 'Курьерская доставка';
  if (bank.length) headings[couriers.length] = 'Выездные представители банков';
  if (other.length) headings[couriers.length + bank.length] = 'Другие профессии';
  return { couriers, bank, other, jobs, headings };
}

export type CityInventory = ReturnType<typeof buildCityInventory>;

type CitySearchEvidence = {
  protectedSlugs: readonly string[];
  verifiedNoSignalSlugs: readonly string[];
};

export function shouldNoindexCity(
  slug: string, rows: readonly GeneratedJob[], signals: CitySearchEvidence = evidence,
): boolean {
  // Absence from the GSC export (top 1,000) is never proof of zero demand.
  return signals.verifiedNoSignalSlugs.includes(slug)
    && !signals.protectedSlugs.includes(slug)
    && !getCitySeoCluster(slug)
    && rows.every(row => unrelatedSources.has(row.sourceSlug));
}

const routes = new Set(detailJobs.map(job => job.slug));
const now = Date.now();
const inventory = new Map(citiesFromJobs.map(city => {
  const rows = getCityJobsFromMap(jobsByCity, city.name);
  return [city.slug, {
    ...buildCityInventory(city.name, rows, routes, now),
    // Keep an existing page during a temporary application or route outage.
    noindex: shouldNoindexCity(city.slug, rows),
  }] as const;
}));

export function getCityInventory(slug: string) {
  const result = inventory.get(slug);
  if (!result) throw new Error(`Unknown listing city: ${slug}`);
  return result;
}

export const courierCities = citiesFromJobs.flatMap(({ slug, name }) => {
  const vacancyCount = getCityInventory(slug).couriers.length;
  return vacancyCount ? [{ slug, name, vacancyCount }] : [];
});

/** Root-relative, slash-terminated URLs shared by HTML, sitemap and audits. */
export function getNoindexCityPaths(): Set<string> {
  const excluded = new Set<string>();
  for (const [slug, city] of inventory) {
    if (city.noindex) excluded.add(`/rabota-kurerom-${slug}/`);
  }
  return excluded;
}
