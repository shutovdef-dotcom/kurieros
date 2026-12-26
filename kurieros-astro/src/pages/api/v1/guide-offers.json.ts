import { detailJobs } from '../../../data/jobs';
import { normalizeCityKey, sortCityNamesByPopulation } from '../../../utils/cities';
import { cityNamesFromJobs } from '../../../utils/citiesIndex';
import { selectGuideOffers, type GuideCatalogue } from '../../../utils/guideVacancies';
import { jobsByCity } from '../../../utils/jobsByCityIndex';

export const prerender = true;

export const GET = () => {
  const routes = new Set(detailJobs.map(job => job.slug));
  const now = Date.now();
  const catalogue: GuideCatalogue = {};
  for (const city of sortCityNamesByPopulation(cityNamesFromJobs)) {
    const rows = jobsByCity.get(normalizeCityKey(city)) ?? [];
    catalogue[city] = selectGuideOffers(city, rows, routes, now);
  }
  return new Response(JSON.stringify(catalogue), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, max-age=600, s-maxage=3600',
      'X-Robots-Tag': 'noindex',
    },
  });
};
