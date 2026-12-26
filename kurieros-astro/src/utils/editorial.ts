import { z } from 'zod';
import edition from '../data/editorial-releases.json';
import calendar from '../data/blog-calendar.json';
import { BLOG_RELEASE_MANIFEST, type BlogReleaseRecord } from './blogManifest';

const localPath = z.string().regex(/^\/[a-z\d][a-z\d/-]*\/$/);
export const editorialSchema = z.object({
  title: z.string().trim().min(20).max(120),
  searchTitle: z.string().trim().min(20).max(70).optional(),
  description: z.string().trim().min(70).max(180),
  author: z.literal('КурьерОк').default('КурьерОк'),
  category: z.string().trim().min(3),
  company: z.string().trim().min(2),
  checkedAt: z.iso.date(),
  sources: z.array(z.object({
    publisher: z.string().min(3),
    url: z.url({ protocol: /^https$/ }),
  })).min(1),
  pillarHref: localPath,
  commercialHref: localPath.optional(),
  relatedSlugs: z.array(z.string().regex(/^[a-z0-9-]+$/)).default([]),
}).strict();

const editorialRelease = z.object({
  slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  firstPublishedAt: z.iso.datetime({ offset: true }),
  sourceCheckedAt: z.iso.datetime({ offset: true }),
  modifiedAt: z.iso.datetime({ offset: true }).optional(),
  revision: z.number().int().positive(),
  contentSha256: z.string().regex(/^[a-f0-9]{64}$/),
}).strict();
export type JournalRelease = Pick<BlogReleaseRecord,
  'slug' | 'firstPublishedAt' | 'sourceCheckedAt' | 'modifiedAt' | 'revision' | 'contentSha256'>;

export function parseEdition(input: unknown, reserved: string[]): JournalRelease[] {
  const keys = new Set(reserved);
  return z.array(editorialRelease).parse(input).map(row => {
    if (keys.has(row.slug)) throw new Error('Duplicate editorial route ' + row.slug);
    keys.add(row.slug);
    const date = Date.parse(row.modifiedAt ?? row.firstPublishedAt);
    const reviewed = Date.parse(row.sourceCheckedAt);
    if (date < Date.parse(row.firstPublishedAt) || reviewed > date ||
        date - reviewed > 30 * 86400000 || (row.revision > 1) !== !!row.modifiedAt) {
      throw new Error('Invalid editorial date or revision for ' + row.slug);
    }
    return row;
  });
}

// Explicitly approved editions share the public journal with scheduled releases.
// Keep the scheduled cursor independent so pending calendar articles remain drafts.
export const EDITORIAL_RELEASES = parseEdition(edition, calendar.entries.map(row => row.slug));
export const JOURNAL_RELEASES: JournalRelease[] =
  [...BLOG_RELEASE_MANIFEST.releases, ...EDITORIAL_RELEASES].sort((a, b) =>
    Date.parse(a.firstPublishedAt) - Date.parse(b.firstPublishedAt) || a.slug.localeCompare(b.slug));
