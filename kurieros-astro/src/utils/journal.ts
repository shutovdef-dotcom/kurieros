import { getCollection, type CollectionEntry } from 'astro:content';
import { JOURNAL_RELEASES, type JournalRelease } from './editorial';
import { getBlogPrimarySources } from './blogSourceRegistry';

export type JournalPost = {
  entry: CollectionEntry<'blog'> | CollectionEntry<'editorial'>;
  release: JournalRelease;
  category: string;
  company: string;
  primarySources: {publisher: string; url: string}[];
};

export async function getJournalPosts(): Promise<JournalPost[]> {
  const [scheduled, editorial] = await Promise.all([getCollection('blog'), getCollection('editorial')]);
  const entries = new Map([...scheduled, ...editorial].map(entry => [entry.id, entry]));
  return JOURNAL_RELEASES.toReversed().map(release => {
    const entry = entries.get(release.slug);
    if (!entry) throw new Error('Missing published article ' + release.slug);
    if (entry.collection === 'editorial') {
      return {entry, release, category: entry.data.category, company: entry.data.company, primarySources: entry.data.sources};
    }
    return {
      entry, release,
      category: entry.data.pillarHref === '/guide/dohod/' ? 'Доход' : 'Работа курьером',
      company: entry.id.includes('yandex-eda') ? 'Яндекс Еда' : 'Все службы',
      primarySources: getBlogPrimarySources(entry.id),
    };
  });
}
