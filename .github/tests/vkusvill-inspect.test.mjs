import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as wait } from 'node:timers/promises';
import { inspect } from '../scripts/vkusvill-inspect.mjs';

function inventory(n) {
  return {
    summary: { expected: n, totalInSitemap: n },
    rows: Array.from({ length: n }, (_, i) => ({
      url: 'https://kurerok.ru/v/vkusvill-bike-' + i + '/', inSitemap: true, google: 'unknown',
    })),
  };
}
const immediate = async () => {};
test('inspection limits concurrency, checkpoints and verifies canonicals', async () => {
  const report = inventory(51);
  const saves = [];
  let active = 0, peak = 0;
  const mock = async (endpoint, opts) => {
    assert.equal(endpoint, 'https://searchconsole.googleapis.com/v1/urlInspection/index:inspect');
    const { inspectionUrl } = JSON.parse(opts.body);
    peak = Math.max(peak, ++active);
    await wait(2);
    active--;
    const googleCanonical = inspectionUrl === report.rows[0].url ? 'https://kurerok.ru/' : inspectionUrl;
    return Response.json({ inspectionResult: { indexStatusResult: { verdict: 'PASS', googleCanonical } } });
  };
  const result = await inspect(report, 'fixture', r => saves.push(r.summary.inspected), mock, immediate);
  assert.equal(peak, 10);
  assert.deepEqual(saves, [0, 25, 50, 51]);
  assert.equal(result.googleConfirmed, 50);
  assert.equal(result.inspectionError, '');
});
test('stops on quota and preserves uninspected URLs', async () => {
  let calls = 0;
  const mock = async () => { calls++; return new Response(null, { status: 429 }); };
  const result = await inspect(inventory(40), 'fixture', () => {}, mock, immediate);
  assert.equal(calls, 1);
  assert.equal(result.googleUnknown, 40);
  assert.equal(result.inspectionError, 'HTTP 429');
});
test('rejects a foreign or duplicate URL before inspecting', async () => {
  for (const url of ['https://example.com/', inventory(2).rows[1].url]) {
    const report = inventory(2);
    report.rows[0].url = url;
    await assert.rejects(inspect(report, 'fixture', () => {}, immediate, immediate), /Invalid inventory/);
  }
});
