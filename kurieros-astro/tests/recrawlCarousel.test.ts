import { describe, expect, it } from 'vitest';
import { buildRecrawlCarouselBatch } from '../src/utils/recrawlCarousel';

describe('buildRecrawlCarouselBatch', () => {
  it('mixes high-GSC vacancy pages with broad restored vacancy rotation', () => {
    const batch = buildRecrawlCarouselBatch({
      date: '2026-07-23',
      limit: 3,
      highPriorityShare: 2 / 3,
      indexablePaths: [
        '/v/a/',
        '/v/b/',
        '/v/c/',
        '/v/d/',
      ],
      gscRows: [
        { path: '/v/a/', clicks: 0, impressions: 4, avgPosition: 3 },
        { path: '/v/b/', clicks: 1, impressions: 1, avgPosition: 10 },
        { path: '/v/c/', clicks: 0, impressions: 10, avgPosition: 5 },
      ],
    });

    expect(batch.queueSizes).toEqual({
      totalIndexable: 4,
      highPriority: 2,
      broad: 2,
    });
    expect(batch.paths).toEqual(['/v/b/', '/v/c/', '/v/a/']);
    expect(batch.urls).toEqual([
      'https://kurerok.ru/v/b/',
      'https://kurerok.ru/v/c/',
      'https://kurerok.ru/v/a/',
    ]);
  });

  it('rotates the daily carousel deterministically by date', () => {
    const commonInput = {
      limit: 2,
      highPriorityShare: 0.5,
      epochDate: '2026-07-23',
      indexablePaths: ['/v/a/', '/v/b/', '/v/c/', '/v/d/'],
      gscRows: [
        { path: '/v/a/', clicks: 2, impressions: 20, avgPosition: 2 },
        { path: '/v/b/', clicks: 1, impressions: 30, avgPosition: 3 },
      ],
    };

    expect(buildRecrawlCarouselBatch({ ...commonInput, date: '2026-07-23' }).paths)
      .toEqual(['/v/a/', '/v/c/']);
    expect(buildRecrawlCarouselBatch({ ...commonInput, date: '2026-07-24' }).paths)
      .toEqual(['/v/b/', '/v/d/']);
  });

  it('uses 200 URLs as the default daily limit for Google Indexing API queues', () => {
    const batch = buildRecrawlCarouselBatch({
      engine: 'google-indexing-api',
      date: '2026-07-23',
      indexablePaths: Array.from({ length: 250 }, (_, index) => `/v/samokat-courier-place-${index}-bicycle/`),
    });

    expect(batch.engine).toBe('google-indexing-api');
    expect(batch.limit).toBe(200);
    expect(batch.urls).toHaveLength(200);
    expect(batch.googleMix?.otherCouriers).toBe(200);
  });

  it('reserves 90% for couriers, counts UTM-normalized rows once and rotates each pool', () => {
    const make = (name: string, count: number) =>
      Array.from({ length: count }, (_, i) => `/v/${name}-place-${i}-auto/`);
    const seen = make('kuper-auto-courier', 200);
    const unseen = make('yandex-eda-courier', 160);
    const banks = make('alfa-bank-representative', 40);
    const input = {
      engine: 'google-indexing-api' as const,
      indexablePaths: [...seen, ...unseen, ...banks, ...seen, '/v/tetrika-teacher-remote/'],
      gscRows: [
        ...seen.map(path => ({ path, impressions: 1 })),
        ...banks.flatMap(path => [{ path, impressions: 2 }, { path, impressions: 3 }]),
        { path: '/v/tetrika-teacher-remote/', clicks: 500 },
        { path: '/v/vkusvill-auto-courier-moskva-auto/', clicks: 700 },
      ],
      epochDate: '2026-12-26',
      limit: 500,
    };
    const first = buildRecrawlCarouselBatch({ ...input, date: '2026-12-26' });
    const second = buildRecrawlCarouselBatch({ ...input, date: '2026-12-27' });
    expect(first.limit).toBe(200);
    expect(first.googleMix).toEqual({ couriersWithDemand: 100, otherCouriers: 80, otherJobsWithDemand: 20 });
    expect(first.paths.filter(path => path.includes('-courier-'))).toHaveLength(180);
    expect(new Set([...first.paths, ...second.paths])).toEqual(new Set([...seen, ...unseen, ...banks]));
    expect(first.paths).toEqual(buildRecrawlCarouselBatch({
      ...input, date: '2026-12-26', indexablePaths: [...input.indexablePaths].reverse(),
    }).paths);
  });

  it('never fills unused courier slots with unrelated jobs or old GSC recommendations', () => {
    const couriers = ['/v/ozon-fresh-courier-moskva-foot/', '/v/kuper-bike-courier-ufa-bicycle/'];
    const jobs = Array.from({ length: 31 }, (_, i) => `/v/tbank-representative-${i}-auto/`);
    const small = buildRecrawlCarouselBatch({
      engine: 'google-indexing-api', date: '2026-12-26', limit: 10,
      indexablePaths: [...couriers, ...jobs],
      gscRows: jobs.map(path => ({ path, clicks: 4 })),
    });
    expect(small.paths).toHaveLength(2);
    expect(small.paths).toEqual(expect.arrayContaining(couriers));
    const fallback = buildRecrawlCarouselBatch({
      engine: 'google-indexing-api', date: '2026-12-26',
      indexablePaths: [...couriers, ...jobs],
      gscRows: jobs.map(path => ({ path, recommendation: 'index_detail', impressions: 4 })),
    });
    expect(new Set(fallback.paths)).toEqual(new Set(couriers));
  });

  it('normalizes clean vacancy URLs and excludes query, hash, and non-vacancy URLs', () => {
    const batch = buildRecrawlCarouselBatch({
      date: '2026-07-23',
      limit: 10,
      indexablePaths: [
        'https://kurerok.ru/v/a',
        'https://kurerok.ru/v/a/',
        'https://kurerok.ru/v/b/?utm=1',
        'https://kurerok.ru/v/c/#fragment',
        '/api/grid/',
        '/rabota-kurerom-moskva/',
      ],
      gscRows: [{ path: '/v/a/', clicks: 10, impressions: 100, avgPosition: 1 }],
    });

    expect(batch.paths).toEqual(['/v/a/']);
    expect(batch.queueSizes.totalIndexable).toBe(1);
  });
});
