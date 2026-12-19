#!/usr/bin/env tsx
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

type SitemapSubmitResult = {
	mode: 'dry_run' | 'submitted';
	siteUrl: string;
	sitemapUrl: string;
	endpoint: string;
	sitemapStatus: number;
	discoveredSitemapFiles: number;
	discoveredUrls: number;
	requiredUrlChecks: Record<string, boolean>;
	requiredPatternChecks: Array<{
		pattern: string;
		minCount: number;
		count: number;
		ok: boolean;
	}>;
	submitStatus: number | 'dry-run';
	ok: boolean;
	responseText?: string;
	outputPath: string;
};

const rootDir = resolve(dirname(new URL(import.meta.url).pathname), '..');
const DEFAULT_SITEMAP_URL = 'https://kurerok.ru/sitemap-index.xml';
const DEFAULT_SITE_URL = 'https://kurerok.ru/';
const VKUSVILL_SITEMAP_URL = 'https://kurerok.ru/sitemap-vkusvill-0.xml';
const VKUSVILL_COMPANY = 'https://kurerok.ru/companies/vkusvill/';
const VKUSVILL_COUNT = 702;
const DEFAULT_ENDPOINT_BASE = 'https://www.googleapis.com/webmasters/v3/sites';

const readOption = (name: string): string | undefined => {
	const exactIndex = process.argv.indexOf(name);
	if (exactIndex >= 0) return process.argv[exactIndex + 1];
	const prefix = `${name}=`;
	return process.argv.find((arg) => arg.startsWith(prefix))?.slice(prefix.length);
};

const readRepeatedOption = (name: string): string[] =>
	process.argv.flatMap((arg, index, args) => {
		if (arg === name) return args[index + 1] ? [args[index + 1]!] : [];
		const prefix = `${name}=`;
		return arg.startsWith(prefix) ? [arg.slice(prefix.length)] : [];
	});

const hasFlag = (name: string): boolean => process.argv.includes(name);

const currentMoscowDate = (): string =>
	new Intl.DateTimeFormat('en-CA', {
		timeZone: 'Europe/Moscow',
		year: 'numeric',
		month: '2-digit',
		day: '2-digit',
	}).format(new Date());

const resolvePath = (path: string): string => (path.startsWith('/') ? path : resolve(rootDir, path));

const parseNonNegativeInteger = (value: string | undefined, fallback: number): number => {
	if (value === undefined) return fallback;
	const parsed = Number(value);
	if (!Number.isInteger(parsed) || parsed < 0) {
		throw new Error(`Expected non-negative integer, got: ${value}`);
	}
	return parsed;
};

const fetchText = async (url: string, redirect: RequestRedirect = 'follow'): Promise<{ status: number; text: string }> => {
	let lastError: unknown;
	for (let attempt = 1; attempt <= 3; attempt += 1) {
		try {
			const response = await fetch(url, {
				method: 'GET',
				redirect,
				signal: AbortSignal.timeout(30_000),
			});
			return {
				status: response.status,
				text: await response.text(),
			};
		} catch (error) {
			lastError = error;
			await new Promise((resolveDelay) => setTimeout(resolveDelay, attempt * 500));
		}
	}

	throw new Error(
		`Failed to fetch ${url}: ${lastError instanceof Error ? lastError.message : String(lastError)}`,
	);
};

const extractLocs = (xml: string): string[] =>
	[...xml.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/g)].map((match) => match[1]!.trim());

const readVkusvillSitemap = async () => {
	// This is a leaf file. Never follow a redirect or fetch a nested sitemap here.
	const { status, text } = await fetchText(VKUSVILL_SITEMAP_URL, 'error');
	if (status !== 200) throw new Error(`VkusVill sitemap HTTP ${status}`);

	// Accept only the urlset structure produced by emit-dist-sitemaps.ts. Reject
	// extra nodes, duplicate loc elements and truncated records before submission.
	const body = text.trim().replace(/^<\?xml version="1\.0" encoding="UTF-8"\?>\s*/, '')
		.match(/^<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">([\s\S]*)<\/urlset>$/)?.[1];
	const record = new RegExp([
		'<url>', '<loc>[^<>\\s]+</loc>', '(?:<lastmod>\\d{4}-\\d{2}-\\d{2}</lastmod>)?',
		'(?:<changefreq>(?:always|hourly|daily|weekly|monthly|yearly|never)</changefreq>)?',
		'(?:<priority>(?:0\\.\\d|1\\.0)</priority>)?', '</url>',
	].join(''), 'g');
	if (!body || body.replace(/>\s+</g, '><').replace(record, '').trim()) {
		throw new Error('Invalid VkusVill sitemap XML');
	}
	const urls = extractLocs(body);
	if (urls.length !== VKUSVILL_COUNT || new Set(urls).size !== VKUSVILL_COUNT) {
		throw new Error(`Expected exactly ${VKUSVILL_COUNT} unique VkusVill URLs`);
	}
	if (!urls.includes(VKUSVILL_COMPANY)) throw new Error('Missing VkusVill company URL');
	const allowed = /^https:\/\/kurerok\.ru\/(?:v\/vkusvill-[a-z0-9-]+|vkusvill\/[a-z0-9-]+\/[a-z0-9-]+)\/$/;
	if (urls.some(url => url !== VKUSVILL_COMPANY && !allowed.test(url))) {
		throw new Error('Unexpected origin or path in VkusVill sitemap');
	}

	// Match the exact catalogue to catch substitutions within allowed prefixes.
	const { detailJobs } = await import('../src/data/jobs');
	const { getVacancyCanonicalPath } = await import('../src/utils/vacancyUrl');
	const { byCity, groups, pointHref } = await import('../src/utils/vkusvillLocations');
	const expected = new Set([
		'/companies/vkusvill/',
		...detailJobs.filter(job => job.applyLink === 'lead-form:vkusvill').map(getVacancyCanonicalPath),
		...Array.from(byCity.values()).flatMap(rows => rows.map(pointHref)),
		...groups.map(group => group.href),
	].map(path => new URL(path, DEFAULT_SITE_URL).href));
	if (expected.size !== VKUSVILL_COUNT || urls.some(url => !expected.has(url))) {
		throw new Error('Published sitemap does not match the VkusVill catalogue');
	}
	return { sitemapFiles: [VKUSVILL_SITEMAP_URL], urls, rootStatus: status };
};

const readSitemapUrls = async (
	sitemapUrl: string,
	seen = new Set<string>(),
): Promise<{ sitemapFiles: string[]; urls: string[]; rootStatus: number }> => {
	if (seen.has(sitemapUrl)) {
		return { sitemapFiles: [], urls: [], rootStatus: 200 };
	}
	seen.add(sitemapUrl);

	const { status, text } = await fetchText(sitemapUrl);
	if (status < 200 || status >= 300) {
		throw new Error(`Failed to fetch sitemap ${sitemapUrl}: HTTP ${status}`);
	}

	const locs = extractLocs(text);
	if (/<sitemapindex[\s>]/i.test(text)) {
		const children = [];
		for (const loc of locs) {
			children.push(await readSitemapUrls(loc, seen));
		}
		return {
			sitemapFiles: [sitemapUrl, ...children.flatMap((child) => child.sitemapFiles)],
			urls: children.flatMap((child) => child.urls),
			rootStatus: status,
		};
	}

	return {
		sitemapFiles: [sitemapUrl],
		urls: locs,
		rootStatus: status,
	};
};

const getAccessToken = (): string | undefined =>
	process.env.GOOGLE_SEARCH_CONSOLE_ACCESS_TOKEN?.trim() ||
	process.env.GOOGLE_WEBMASTERS_ACCESS_TOKEN?.trim();

const buildEndpoint = (siteUrl: string, sitemapUrl: string): string =>
	`${DEFAULT_ENDPOINT_BASE}/${encodeURIComponent(siteUrl)}/sitemaps/${encodeURIComponent(sitemapUrl)}`;

const submitSitemap = async (
	endpoint: string,
	accessToken: string,
): Promise<{ status: number; ok: boolean; text: string }> => {
	const response = await fetch(endpoint, {
		method: 'PUT',
		headers: {
			Authorization: `Bearer ${accessToken}`,
		},
	});
	return {
		status: response.status,
		ok: response.ok,
		text: await response.text(),
	};
};

const date = readOption('--date') ?? process.env.RECRAWL_DATE ?? currentMoscowDate();
const siteUrl = readOption('--site-url') ?? process.env.GSC_SITE_URL ?? DEFAULT_SITE_URL;
const sitemapUrl = readOption('--sitemap') ?? process.env.GOOGLE_SITEMAP_URL ?? DEFAULT_SITEMAP_URL;
const vkusvill = hasFlag('--vkusvill') || sitemapUrl === VKUSVILL_SITEMAP_URL;
if (vkusvill && (sitemapUrl !== VKUSVILL_SITEMAP_URL || siteUrl !== DEFAULT_SITE_URL || readOption('--endpoint') !== undefined)) {
	throw new Error('VkusVill requires its exact sitemap URL, site and Google endpoint');
}
const outputPath = resolvePath(
	readOption('--out') ?? `output/google-sitemap-submit/google-sitemap-submit-${vkusvill ? 'vkusvill-' : ''}${date}.json`,
);
const requiredUrls = readRepeatedOption('--require-url');
if (vkusvill) requiredUrls.push(VKUSVILL_COMPANY);
const requiredPattern = readOption('--require-pattern');
const minRequiredPatternCount = parseNonNegativeInteger(
	readOption('--min-required-pattern-count'),
	requiredPattern ? 1 : 0,
);
const dryRun = hasFlag('--dry-run') || !hasFlag('--confirm-submit');
const endpoint = readOption('--endpoint') ?? buildEndpoint(siteUrl, sitemapUrl);

const sitemap = vkusvill ? await readVkusvillSitemap() : await readSitemapUrls(sitemapUrl);
const sitemapUrlSet = new Set(sitemap.urls);
const requiredUrlChecks = Object.fromEntries(
	requiredUrls.map((url) => [url, sitemapUrlSet.has(url)]),
);
const requiredPatternChecks = requiredPattern
	? [
			{
				pattern: requiredPattern,
				minCount: minRequiredPatternCount,
				count: sitemap.urls.filter((url) => new RegExp(requiredPattern).test(url)).length,
				ok:
					sitemap.urls.filter((url) => new RegExp(requiredPattern).test(url)).length >=
					minRequiredPatternCount,
			},
		]
	: [];

const missingRequiredUrls = Object.entries(requiredUrlChecks)
	.filter(([, ok]) => !ok)
	.map(([url]) => url);
const failedPatternChecks = requiredPatternChecks.filter((check) => !check.ok);
if (missingRequiredUrls.length > 0 || failedPatternChecks.length > 0) {
	throw new Error(
		[
			'Refusing to submit sitemap because required URL/pattern checks failed.',
			...(missingRequiredUrls.length > 0
				? [`Missing URLs: ${missingRequiredUrls.slice(0, 5).join(', ')}`]
				: []),
			...(failedPatternChecks.length > 0
				? failedPatternChecks.map(
						(check) =>
							`Pattern ${check.pattern} matched ${check.count}, expected at least ${check.minCount}`,
					)
				: []),
		].join(' '),
	);
}

const accessToken = dryRun ? undefined : getAccessToken();
if (!dryRun && !accessToken) {
	throw new Error(
		'Missing Google Search Console access token. Set GOOGLE_SEARCH_CONSOLE_ACCESS_TOKEN or GOOGLE_WEBMASTERS_ACCESS_TOKEN.',
	);
}

const submit = dryRun
	? { status: 'dry-run' as const, ok: true, text: '' }
	: await submitSitemap(endpoint, accessToken!);

const result: SitemapSubmitResult = {
	mode: dryRun ? 'dry_run' : 'submitted',
	siteUrl,
	sitemapUrl,
	endpoint,
	sitemapStatus: sitemap.rootStatus,
	discoveredSitemapFiles: sitemap.sitemapFiles.length,
	discoveredUrls: sitemap.urls.length,
	requiredUrlChecks,
	requiredPatternChecks,
	submitStatus: submit.status,
	ok: submit.ok,
	...(submit.text ? { responseText: submit.text.slice(0, 2_000) } : {}),
	outputPath,
};

await mkdir(dirname(outputPath), { recursive: true });
await writeFile(outputPath, `${JSON.stringify(result, null, 2)}\n`, 'utf8');
console.log(JSON.stringify(result, null, 2));

if (!result.ok) {
	process.exitCode = 1;
}
