type Inspection = { verdict?: string; googleCanonical?: string };

export function googlePageState(url: string, inspection?: Inspection) {
  if (!inspection?.verdict) return 'unknown';
  if (inspection.googleCanonical && inspection.googleCanonical !== url) return 'different_canonical';
  if (inspection.verdict === 'PASS' && inspection.googleCanonical === url) return 'indexed';
  if (['FAIL', 'NEUTRAL'].includes(inspection.verdict)) return 'not_confirmed';
  return 'unknown';
}

// Use a current Webmaster "Pages in search" export, never a list of crawl events.
// Missing rows cannot establish exclusion, especially in a partial export.
export function yandexSearchableUrls(text: string) {
  const confirmed = new Set<string>();
  for (const line of text.split(/\r?\n/)) {
    const cells = line.split(/[;\t,]/).map(s => s.trim().replace(/^"|"$/g, ''));
    if (!cells.includes('SEARCHABLE')) continue;
    const urls = cells.filter(s => /^https:\/\/kurerok\.ru\//.test(s));
    if (urls.length === 1) confirmed.add(urls[0]);
  }
  if (!confirmed.size) throw Error('No SEARCHABLE rows for kurerok.ru. Check the Webmaster export.');
  return confirmed;
}
