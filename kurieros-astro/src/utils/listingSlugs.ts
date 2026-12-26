/**
 * Compute the set of `rabota-kurerom-{slug}/` listing URLs that should be
 * excluded from indexing. City exclusions require verified absence of demand;
 * category/facet pages stay stricter at 0 or 1 active vacancies because they
 * duplicate broader hubs more easily.
 *
 * The selection logic mirrors the filter inside [slug].astro:
 *   - city listings: see cityListingInventory.ts for the shared evidence rule.
 *   - `category` listings: vacancies that match the category's optional
 *     tag and/or its full-text query
 *
 * Returned Set entries are paths (no trailing slash, no host) like
 *   `/rabota-kurerom-ezhednevnaya-oplata`.
 */

import jobsData from '../data/jobs';
import { CATEGORIES } from '../data/constants';
import { getNoindexCityPaths } from './cityListingInventory';
import { filterJobsByCriteria } from './jobFilters';
import { HUB_CONFIGS, isHubEmpty } from './transportHubs';

// Slugs with bespoke content overrides inside src/pages/[slug].astro
// that always render a non-empty fallback list (e.g. ezhednevnaya-oplata
// substitutes weekly-payout vacancies because daily-payout doesn't
// exist in our catalogue). Excluded from the empty-paths set so they
// stay in the sitemap with `index, follow`.
const CONTENT_OVERRIDE_CATEGORY_SLUGS = new Set<string>([
	'ezhednevnaya-oplata',
]);

export function getEmptyListingPaths(): Set<string> {
	const empty = new Set(Array.from(getNoindexCityPaths(), path => path.slice(0, -1)));

	// Category-listing emptiness uses the same tag+search predicate as
	// the SSR page. The `Ежеднев` / `Еженед` payment_freq lookup flows
	// naturally through `search` (see jobFilters.ts).
	for (const category of CATEGORIES) {
		if (CONTENT_OVERRIDE_CATEGORY_SLUGS.has(category.slug)) {
			continue;
		}
		const matched = filterJobsByCriteria(jobsData, {
			tag: category.tag || 'all',
			search: category.query || '',
		});
		if (matched.length <= 1) {
			empty.add(`/rabota-kurerom-${category.slug}`);
		}
	}

	// Decision A: hub pages that have zero matching jobs must also be excluded
	// from the sitemap and marked noindex (same thin-content rationale as
	// category/city listings). Bare paths — no trailing slash — matching the
	// convention of city/category entries above (getEmptyListingUrls appends
	// the trailing slash before comparing against sitemap URLs).
	for (const cfg of Object.values(HUB_CONFIGS)) {
		if (isHubEmpty(jobsData, cfg)) {
			empty.add(`/${cfg.slug}`);
		}
	}

	return empty;
}

/**
 * Sitemap-friendly variant — returns full URLs (with site origin and
 * trailing slash) so the @astrojs/sitemap `filter` callback can do a
 * direct `.has()` check against the URL it's about to emit.
 */
export function getEmptyListingUrls(siteUrl: string): Set<string> {
	const base = siteUrl.replace(/\/$/, '');
	const out = new Set<string>();
	for (const path of getEmptyListingPaths()) {
		out.add(`${base}${path}/`);
	}
	return out;
}
