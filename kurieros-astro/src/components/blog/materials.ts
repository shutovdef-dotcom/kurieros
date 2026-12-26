import type { getJournalPosts } from '../../utils/journal';
import { getItemsByTopic, knowledgeBaseData, resolveCompanyLinks, TOPIC_META } from '../../utils/knowledge';
import { formatRussianPlural } from '../../utils/format';

export type JournalPost = Awaited<ReturnType<typeof getJournalPosts>>[number];

export type Material = {
  href: string;
  title: string;
  description: string;
  category: string;
  companies: string[];
  date: string;
  length: string;
  keywords: string;
  cover: string;
};

const dateFormat = new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Moscow',
});
export const formatDate = (date: string) => dateFormat.format(new Date(date)).replace(/\sг\.$/, '');

const guideCategories: Record<string, string> = {
  shtrafy: 'Штрафы',
  medknizhka: 'Оформление',
  oformlenie: 'Оформление',
  'kurer-ozon-fresh': 'Начало работы',
  transport: 'Транспорт',
  sravnenie: 'Начало работы',
  'vyplaty-vkusvill': 'Выплаты',
};

const employerHubs: Record<string, string> = {
  'ВкусВилл': 'vkusvill',
  'Купер': 'kuper-ex-sbermarket',
  'Яндекс Еда': 'yandex-eda',
  'Самокат': 'samokat',
  'Ozon fresh': 'ozon-fresh',
  Ozon: 'ozon',
};

export const employers = Object.entries(employerHubs).map(([name, slug]) => ({
  name, href: '/companies/' + slug + '/',
}));
export const supportsShiftEstimate = (post: JournalPost) =>
  ['Доход', 'Выплаты', 'Бонусы'].includes(post.category)
  || ['/guide/dohod/', '/guide/vyplaty/'].includes(post.entry.data.pillarHref);

const coverArt = (name: string) => '/images/journal/' + name + '.webp';

function postCover(slug: string, category: string): string {
  if (slug === 'shtrafy-vkusvill') return '/images/vkusvill-bike-courier.webp';
  if (/prilozheniy|prilozhenie/.test(slug)) return coverArt('apps');
  if (/bike|transport|elektrovelosiped/.test(slug)) return coverArt('bike');
  if (/osporit|klient|otmena-i-vozvrat/.test(slug)) return coverArt('appeal');
  if (/pauza|ozhidanie/.test(slug)) return coverArt('wait');
  if (/medknizhka|oformlenie/.test(slug)) return coverArt('documents');
  if (/ili-|sravnenie/.test(slug)) return coverArt('compare');
  const categories: Record<string, string> = {
    'График': 'slot', 'Штрафы': 'fines', 'Бонусы': 'bonus', 'Выплаты': 'pay',
    'Рейтинг': 'rating', 'Доход': 'income', 'Сравнение': 'compare', 'Транспорт': 'bike',
  };
  return coverArt(categories[category] || 'map');
}

export function asMaterial({entry, release, company, category}: JournalPost): Material {
  const {title, description} = entry.data;
  const minutes = Math.max(1, Math.ceil((entry.body || '').trim().split(/\s+/).length / 200));
  return {
    title, description, category,
    href: '/blog/' + entry.id + '/',
    companies: company && company !== 'Все службы' ? company.split(' и ') : [],
    date: release.modifiedAt || release.firstPublishedAt,
    length: minutes + ' мин',
    keywords: 'primaryIntent' in entry.data && typeof entry.data.primaryIntent === 'string' ? entry.data.primaryIntent : '',
    cover: postCover(entry.id, category),
  };
}

// Link to the canonical guide instead of republishing the same answers as blog posts.
const guides = Object.entries(TOPIC_META)
  .filter(([topic]) => Object.hasOwn(knowledgeBaseData.reviewedTopics, topic))
  .map(([topic, meta]): Material => {
    const questions = getItemsByTopic(topic);
    const companies = resolveCompanyLinks(questions.flatMap(item => item.company_scope))
      .filter(company => company.href).map(company => company.name);
    const category = guideCategories[meta.slug] || guideCategories[meta.slug.split('-')[0]] || 'Начало работы';
    return {
      href: '/guide/' + meta.slug + '/',
      title: meta.title,
      description: meta.description,
      category, companies,
      date: meta.contentUpdatedAt || knowledgeBaseData.updated,
      length: questions.length + ' ' + formatRussianPlural(questions.length, ['вопрос', 'вопроса', 'вопросов']),
      keywords: questions.map(item => item.question).join(' '),
      cover: postCover(meta.slug, category),
    };
  });

export function journalMaterials(posts: JournalPost[]) {
  const featured = '/guide/shtrafy-vkusvill/';
  const ordered = [...posts.map(asMaterial), ...guides]
    .sort((a, b) => Number(b.href === featured) - Number(a.href === featured)
      || Date.parse(b.date) - Date.parse(a.date));
  const pending = [...new Map(ordered.map(item => [item.href, item])).values()];
  // Vary the company and topic within each day's edition, keeping other dates in order.
  const picks = ['vkusvill-ili-yandex-eda', 'prilozheniya-dlya-kurerov', 'x5-sloty-kurera', 'vkusvill-ili-kuper', 'yandex-eda-bonusy-i-doplaty',
    'magnit-vyplaty', 'samokat-shtrafy-i-otmena', 'kuper-arenda-elektrovelosipeda'];
  const selected: Material[] = [];
  while (pending.length) {
    const day = formatDate(pending[0].date);
    const group = pending.filter(item => formatDate(item.date) === day);
    const recent = selected.slice(-4);
    const score = (item: Material) => {
      if (item.href === featured) return 100;
      const pick = picks.findIndex(slug => item.href === '/blog/' + slug + '/');
      if (pick !== -1) return 20 - pick;
      return recent.reduce((rank, last, i) => rank
        - (last.cover === item.cover ? 3 * (i + 1) : 0)
        - (last.companies.some(name => item.companies.includes(name)) ? i + 1 : 0), 0);
    };
    const next = group.reduce((best, item) => score(item) > score(best) ? item : best);
    selected.push(next);
    pending.splice(pending.indexOf(next), 1);
  }
  return selected;
}

export function relatedMaterials(post: JournalPost, all: Material[]) {
  const current = asMaterial(post);
  const related = post.entry.data.relatedSlugs.map(slug => '/blog/' + slug + '/');
  const rank = (item: Material) => {
    const index = related.indexOf(item.href);
    if (index >= 0) return 100 - index;
    return (item.companies.some(company => current.companies.includes(company)) ? 4 : 0)
      + (item.category === current.category ? 2 : 0);
  };
  return all.filter(item => item.href !== current.href && item.href !== post.entry.data.pillarHref)
    .sort((a, b) => rank(b) - rank(a)).slice(0, 3);
}
