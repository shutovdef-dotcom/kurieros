import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { parse } from 'yaml';
import { editorialSchema, type JournalRelease } from '../src/utils/editorial';

export function verifyInlineTargets(body: string, sources: { url: string }[], slug: string) {
  const cited = new Set(sources.map(source => source.url));
  for (const [, href] of body.matchAll(/\]\(\s*([^\s)]*)/g)) {
    if (/^(?:\/(?!\/)|#.)/.test(href) || cited.has(href)) continue;
    throw new Error('Invalid or unlisted editorial link in ' + slug + ': ' + href);
  }
}

export async function verifyEditorialEdition(root: string, releases: JournalRelease[], publicSlugs: Set<string>) {
  for (const row of releases) {
    const raw = await readFile(resolve(root, 'src/content/editorial', row.slug + '.md'), 'utf8');
    const parts = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]+)$/);
    if (!parts) throw new Error('Missing editorial metadata for ' + row.slug);
    const data = editorialSchema.parse(parse(parts[1]));
    if (row.contentSha256 !== createHash('sha256').update(raw).digest('hex')) {
      throw new Error('Review the editorial changes and record a new revision for ' + row.slug);
    }
    const date = new Intl.DateTimeFormat('en-CA', {timeZone: 'Europe/Moscow'}).format(new Date(row.sourceCheckedAt));
    if (date !== data.checkedAt || Date.parse(row.modifiedAt ?? row.firstPublishedAt) > Date.now()) {
      throw new Error('Review and publication dates are inconsistent for ' + row.slug);
    }
    verifyInlineTargets(parts[2], data.sources, row.slug);
    const inlineSlugs = Array.from(parts[2].matchAll(/\]\(\/blog\/([a-z0-9-]+)\//g), m => m[1]);
    if ([...data.relatedSlugs, ...inlineSlugs].some(s => !publicSlugs.has(s) || s === row.slug)) {
      throw new Error('Editorial link points to a draft or to itself in ' + row.slug);
    }
  }
}
