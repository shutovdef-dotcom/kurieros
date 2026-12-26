import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { RecrawlCarouselGscRow } from '../src/utils/recrawlCarousel';

// Keep private page metrics outside public/, the Git checkout and the uploaded report.
export const demandFile = resolve(
  dirname(fileURLToPath(import.meta.url)), '../output/seo-indexability/google-vacancy-demand.json',
);
const property = 'https://kurerok.ru/';
const endpoint = `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(property)}/searchAnalytics/query`;
const dayMs = 86_400_000;
const shift = (date: string, days: number) =>
  new Date(Date.parse(date) + days * dayMs).toISOString().slice(0, 10);

export type GoogleDemand = {
  startDate: string;
  endDate: string;
  rows: RecrawlCarouselGscRow[];
};

type SearchRow = { keys: string[]; clicks: number; impressions: number; position: number };

// GSC also reports clicks on tagged Google Jobs links. Count their demand
// against the canonical page, without adding tagged URLs to the queue.
export function vacancyDemandPath(value: string) {
  if (!/^https:\/\/kurerok\.ru\/v\/[a-z0-9-]+\/(?:\?[^#]+)?$/.test(value)) return null;
  const { pathname, searchParams } = new URL(value);
  for (const key of searchParams.keys()) {
    if (!['utm_source', 'utm_medium', 'utm_campaign'].includes(key)) return null;
  }
  return pathname;
}

export function validateDemand(data: GoogleDemand, date: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data.endDate) ||
      data.startDate !== shift(data.endDate, -27) ||
      data.endDate > date || data.endDate < shift(date, -7) ||
      !Array.isArray(data.rows) || !data.rows.length ||
      !data.rows.every(row => /^\/v\/[a-z0-9-]+\/$/.test(row.path) &&
        Number.isFinite(row.clicks) && Number.isFinite(row.impressions) &&
        Number(row.clicks) >= 0 && Number(row.impressions) >= 0)) {
    throw new Error('Missing, invalid or outdated 28-day Search Console report');
  }
  return data;
}

export async function fetchDemand(date: string, token: string, request = fetch): Promise<GoogleDemand> {
  if (!token) throw new Error('Missing Search Console read token');
  async function query(startDate: string, endDate: string, dimension: 'page' | 'date') {
    const response = await request(endpoint, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(20_000),
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        startDate, endDate, type: 'web', dataState: 'final', dimensions: [dimension],
        rowLimit: 25000,
        dimensionFilterGroups: [{ filters: [
          { dimension: 'page', operator: 'contains', expression: `${property}v/` },
        ] }],
      }),
    });
    if (!response.ok) throw new Error(`Search Console returned HTTP ${response.status}`);
    const { rows } = await response.json() as { rows?: SearchRow[] };
    if (!rows?.length || rows.length === 25000) throw new Error('Missing or truncated Search Console report');
    return rows;
  }
  const days = await query(shift(date, -7), date, 'date');
  const endDate = days.map(row => row.keys[0]!).sort().at(-1)!;
  const startDate = shift(endDate, -27);
  const pages = await query(startDate, endDate, 'page');
  const rows = pages.flatMap(({ keys: [url], clicks, impressions }) => {
    const path = url && vacancyDemandPath(url);
    return path ? [{ path, clicks, impressions }] : [];
  });
  return validateDemand({ startDate, endDate, rows }, date);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const demand = await fetchDemand(process.argv[2]!, process.env.GOOGLE_SEARCH_CONSOLE_ACCESS_TOKEN ?? '');
  await mkdir(dirname(demandFile), { recursive: true });
  await writeFile(demandFile, JSON.stringify(demand), { mode: 0o600 });
  console.log(`Read Search Console vacancy data for ${demand.startDate} through ${demand.endDate}.`);
}
