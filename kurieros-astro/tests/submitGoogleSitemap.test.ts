import { readFileSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parse } from 'yaml';
import { detailJobs } from '../src/data/jobs';
import { getVacancyCanonicalPath } from '../src/utils/vacancyUrl';
import { byCity, groups, pointHref } from '../src/utils/vkusvillLocations';

vi.mock('node:fs/promises', async (original) => ({
	...await original<typeof import('node:fs/promises')>(),
	mkdir: vi.fn(),
	writeFile: vi.fn(),
}));

const index = 'https://kurerok.ru/sitemap-index.xml';
const leaf = 'https://kurerok.ru/sitemap-vkusvill-0.xml';
const company = 'https://kurerok.ru/companies/vkusvill/';
const urls = [
	company,
	...detailJobs.filter(job => job.applyLink === 'lead-form:vkusvill')
		.map(job => 'https://kurerok.ru' + getVacancyCanonicalPath(job)),
	...Array.from(byCity.values()).flat().map(point => 'https://kurerok.ru' + pointHref(point)),
	...groups.map(group => 'https://kurerok.ru' + group.href),
];
const xml = (links: string[]) => `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  ${links.map(url => `<url>
    <loc>${url}</loc>
    <lastmod>2026-12-19</lastmod>
    <changefreq>daily</changefreq>
    <priority>0.8</priority>
  </url>`).join('\n')}
</urlset>`;

const argv = process.argv;
const request = vi.fn<typeof fetch>();
const run = async (body: string, args = ['--vkusvill', '--sitemap=' + leaf], status = 200) => {
	process.argv = [...argv.slice(0, 2), '--dry-run', ...args];
	request.mockResolvedValueOnce(new Response(body, { status }));
	await import('../scripts/submit-google-sitemap');
};

beforeEach(() => {
	vi.resetModules();
	request.mockReset();
	vi.doMock('../src/data/jobs', () => ({ detailJobs }));
	vi.stubGlobal('fetch', request);
	vi.stubEnv('GSC_SITE_URL', 'https://kurerok.ru/');
	vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => {
	process.argv = argv;
	vi.doUnmock('../src/data/jobs');
	vi.unstubAllEnvs();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
	vi.clearAllMocks();
});

describe('Google Sitemap Submit', () => {
	it('keeps the automatic index checks and offers the VkusVill file only for manual dispatch', () => {
		const workflow = parse(readFileSync('../.github/workflows/google-sitemap-submit.yml', 'utf8'));
		const option = workflow.on.workflow_dispatch.inputs.sitemap_url;
		expect(option).toMatchObject({ type: 'choice', default: index, options: [index, leaf] });
		expect(workflow.on.workflow_run.workflows).toContain('Deploy Astro to Timeweb');
		const steps: { if?: string; run?: string }[] = workflow.jobs.submit.steps;
		const submit = steps.filter(step => step.run?.includes('google:sitemap:submit'));
		expect(submit).toHaveLength(2);
		expect(submit[0]!.if).toContain(index);
		expect(submit[0]!.run).toContain('sravnenie-zarplat-kurerov-moskva/');
		expect(submit[0]!.run).toContain('sravnenie-zarplat-kurerov-sankt-peterburg/');
		expect(submit[0]!.run).toContain('--min-required-pattern-count=1000');
		expect(submit[1]!.if).toContain("github.event_name == 'workflow_dispatch'");
		expect(submit[1]!.run).toContain('--vkusvill');
		expect(submit[1]!.run).toContain('--sitemap=' + leaf);
	});

	it('verifies a complete catalogue in any order, with exactly one GET and no submission', async () => {
		await run(xml([...urls].reverse()));
		expect(request).toHaveBeenCalledExactlyOnceWith(leaf, expect.objectContaining({ method: 'GET', redirect: 'error' }));
		const report = JSON.parse(String(vi.mocked(writeFile).mock.calls[0]![1]));
		expect(report).toMatchObject({
			mode: 'dry_run', sitemapUrl: leaf, discoveredUrls: 702, discoveredSitemapFiles: 1,
			requiredUrlChecks: { [company]: true }, submitStatus: 'dry-run', ok: true,
		});
	});

	it.each([
		['missing row', xml(urls.slice(0, -1))],
		['extra row', xml([...urls, company])],
		['duplicate company', xml([company, company, ...urls.slice(2)])],
		['duplicate job', xml([company, urls[1]!, ...urls.slice(1, -1)])],
		['missing company', xml(['https://kurerok.ru/vkusvill/city/address/', ...urls.slice(1)])],
		['other origin', xml(urls).replace('kurerok.ru/v/', 'other.example/v/')],
		['other employer', xml(urls).replace('/v/vkusvill-', '/v/other-')],
		['nonexistent address', xml(urls).replace('/vkusvill/moskva/', '/vkusvill/fake-city/')],
		['truncated file', xml(urls).replace('</urlset>', '')],
		['extra empty record', xml(urls).replace('</urlset>', '<url><loc></loc></url></urlset>')],
		['nested sitemap', '<sitemapindex><sitemap><loc>https://other.example/</loc></sitemap></sitemapindex>'],
	])('rejects %s without following links', async (_, document) => {
		await expect(run(document)).rejects.toThrow(/VkusVill/);
		expect(request).toHaveBeenCalledOnce();
		expect(writeFile).not.toHaveBeenCalled();
	});

	it('rejects HTTP errors even with a complete URL set', async () => {
		await expect(run(xml(urls), undefined, 503)).rejects.toThrow('HTTP 503');
		expect(writeFile).not.toHaveBeenCalled();
	});

	it.each([index, leaf + '?test', leaf.replace('-0.', '-1.'), leaf.replace('kurerok.ru', 'other.example')])(
		'rejects a different target in VkusVill mode before fetching %s', async target => {
			await expect(run('', ['--vkusvill', '--sitemap=' + target])).rejects.toThrow(/exact sitemap URL/);
			expect(request).not.toHaveBeenCalled();
		},
	);
});
