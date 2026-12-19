// Read-only URL Inspection for the inventory validated by npm run vkusvill:index.
import { readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { setTimeout as wait } from 'node:timers/promises';
import { googlePageState } from '../../kurieros-astro/src/utils/vkusvillIndexReport.ts';

const site = 'https://kurerok.ru/';
const endpoint = 'https://searchconsole.googleapis.com/v1/urlInspection/index:inspect';
const valid = /^https:\/\/kurerok\.ru\/(?:v\/vkusvill-[a-z0-9-]+|vkusvill\/[a-z0-9-]+\/[a-z0-9-]+|companies\/vkusvill)\/$/;

export async function inspect(report, token, save, request = fetch, pause = wait) {
  const { rows, summary } = report;
  if (!token || !rows.length || rows.length !== summary.expected || summary.totalInSitemap !== rows.length ||
      rows.length > 1000 || new Set(rows.map(r => r.url)).size !== rows.length ||
      !rows.every(r => r.inSitemap && valid.test(r.url))) throw Error('Invalid inventory or missing authorization');
  const pending = new Set();
  let completed = 0;
  let failure = '';
  function checkpoint() {
    Object.assign(summary, {
      checkedAt: new Date().toISOString(),
      inspected: completed,
      googleConfirmed: rows.filter(r => r.google === 'indexed').length,
      googleUnknown: rows.filter(r => r.google === 'unknown').length,
      inspectionError: failure || (completed === rows.length ? '' : 'Incomplete'),
    });
    save(report);
  }
  async function check(row) {
    try {
      const res = await request(endpoint, {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(15000),
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ siteUrl: site, inspectionUrl: row.url }),
      });
      if (!res.ok) {
        failure ||= 'HTTP ' + res.status;
        return;
      }
      const status = (await res.json()).inspectionResult?.indexStatusResult;
      if (!status) throw Error('Missing inspection');
      row.google = googlePageState(row.url, status);
      row.lastCrawlTime = status.lastCrawlTime ?? '';
      completed++;
    } catch {
      failure ||= 'Inspection unavailable';
    }
    if (completed % 25 === 0) checkpoint();
  }
  // Limit both concurrent requests and request starts. Do not retry quota failures.
  checkpoint();
  for (const row of rows) {
    if (pending.size >= 10) await Promise.race(pending);
    if (failure) break;
    const task = check(row).finally(() => pending.delete(task));
    pending.add(task);
    await pause(160);
  }
  await Promise.all(pending);
  checkpoint();
  return summary;
}

if (import.meta.main) {
  const directory = 'output/vkusvill-index';
  const files = readdirSync(directory).filter(name => name.endsWith('.json'));
  if (files.length !== 1) throw Error('Expected one fresh inventory in the CI workspace');
  const file = directory + '/' + files[0];
  const summary = await inspect(JSON.parse(readFileSync(file, 'utf8')), process.env.GOOGLE_SEARCH_CONSOLE_ACCESS_TOKEN, data => {
    writeFileSync(file + '.tmp', JSON.stringify(data, null, 2));
    renameSync(file + '.tmp', file);
    console.log('Inspected', data.summary.inspected, 'of', data.rows.length);
  });
  console.log(summary);
  if (summary.inspectionError) process.exitCode = 1;
}
