import { describe, expect, it, vi } from 'vitest';
import { fetchDemand, validateDemand, vacancyDemandPath } from '../scripts/google-vacancy-demand';

describe('Google vacancy demand', () => {
  it('reads 28 finalized days through the most recent available date', async () => {
    const page = 'https://kurerok.ru/v/example-courier-city-bicycle/';
    const request = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ rows: [
        { keys: ['2026-12-24'] }, { keys: ['2026-12-22'] },
      ] }))
      .mockResolvedValueOnce(Response.json({ rows: [
        { keys: [page], clicks: 7, impressions: 30 },
        { keys: [page + '?utm_campaign=google_jobs_apply&utm_source=google_jobs_apply&utm_medium=organic'], clicks: 1, impressions: 1 },
        { keys: ['https://other.example/v/example-courier-city-bicycle/'], clicks: 1, impressions: 1 },
      ] }));
    const result = await fetchDemand('2026-12-26', 'test-token', request);
    expect(result.startDate).toBe('2026-11-27');
    expect(result.endDate).toBe('2026-12-24');
    expect(result.rows.map(row => row.path)).toEqual(Array(2).fill(new URL(page).pathname));
    expect(request).toHaveBeenCalledTimes(2);
    const [url, options] = request.mock.calls[1]!;
    expect(url).toBe('https://www.googleapis.com/webmasters/v3/sites/https%3A%2F%2Fkurerok.ru%2F/searchAnalytics/query');
    expect(options?.redirect).toBe('error');
    expect(JSON.parse(String(options?.body))).toMatchObject({
      startDate: '2026-11-27', endDate: '2026-12-24', dimensions: ['page'], type: 'web',
      dataState: 'final', rowLimit: 25000,
    });
    expect(JSON.stringify(result)).not.toContain('test-token');
    expect(() => validateDemand(result, '2027-01-03')).toThrow();
    expect(() => validateDemand(result, '2026-12-23')).toThrow();
    expect(() => validateDemand({ ...result, rows: [] }, '2026-12-26')).toThrow();
    expect(() => validateDemand({ ...result, startDate: '2026-06-30' }, '2026-12-26')).toThrow();
  });

  it('discards non-vacancy and non-canonical URLs', () => {
    for (const suffix of ['v/job/?city=ufa', 'v/job/#form', 'v/job/other/', 'companies/vkusvill/', 'v/../']) {
      expect(vacancyDemandPath('https://kurerok.ru/' + suffix)).toBeNull();
    }
  });

  it('fails safely on a missing token, empty data or denied access without printing a response body', async () => {
    const request = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({}))
      .mockResolvedValueOnce(new Response('private response', { status: 403 }));
    await expect(fetchDemand('2026-12-26', '', request)).rejects.toThrow('Missing Search Console read token');
    expect(request).not.toHaveBeenCalled();
    await expect(fetchDemand('2026-12-26', 'test', request)).rejects.toThrow('Missing or truncated');
    await expect(fetchDemand('2026-12-26', 'test', request)).rejects.toThrow(/^Search Console returned HTTP 403$/);
  });
});
