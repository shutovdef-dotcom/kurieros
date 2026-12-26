import { DOSTAVISTA_APPLY, KUPER_PACKER_APPLY, SAMOKAT_APPLY, YANDEX_EDA_APPLY, YANDEX_LAVKA_APPLY } from '../data/partnerLinks';

// Launch only active offers for the matching courier role. No cargo redirects for
// parcel couriers, and no archived X5 campaign until its replacement is available.
export const journalBrands = {
  vkusvill: { name: 'ВкусВилл', href: '/companies/vkusvill/', mode: 'form', color: '#08794e', paper: '#b5edd2', mark: 'ВВ' },
  'yandex-eda': { name: 'Яндекс Еда', href: YANDEX_EDA_APPLY, mode: 'partner', color: '#663101', paper: '#ffdc5e', mark: 'Еда' },
  'yandex-lavka': { name: 'Яндекс Лавка', href: YANDEX_LAVKA_APPLY, mode: 'partner', color: '#075ba0', paper: '#a4e1fc', mark: 'Лавка' },
  'yandex-dostavka': { name: 'Яндекс Доставка', href: 'https://dostavka.yandex.ru/for-courier/', mode: 'official', color: '#9e331a', paper: '#ffc6aa', mark: 'Я Д' },
  samokat: { name: 'Самокат', href: SAMOKAT_APPLY, mode: 'partner', color: '#b00846', paper: '#ffbdd5', mark: 'С' },
  kuper: { name: 'Купер', href: '/companies/kuper-ex-sbermarket/', mode: 'form', color: '#225c13', paper: '#c4e895', mark: 'К' },
  x5: { name: 'X5 Доставка', href: 'https://x5staff.ru/landing-courier/', mode: 'official', color: '#275317', paper: '#ddf7af', mark: 'X5' },
  magnit: { name: 'Магнит Доставка', href: 'https://couriers.magnit.ru/', mode: 'official', color: '#ad1620', paper: '#ffb9b5', mark: 'М' },
  dostavista: { name: 'Достависта', href: DOSTAVISTA_APPLY, mode: 'partner', color: '#672fa4', paper: '#dfccff', mark: 'Д' },
  ozon: { name: 'Ozon', href: '/companies/ozon/', mode: 'form', color: '#1244bc', paper: '#bbd4ff', mark: 'Ozon' },
  'ozon-fresh': { name: 'Ozon fresh', href: '/companies/ozon-fresh/', mode: 'form', color: '#03675f', paper: '#9de9ed', mark: 'fresh' },
} as const;
export type JournalBrand = keyof typeof journalBrands;
export const brandKeys = Object.keys(journalBrands) as JournalBrand[];
export function comparisonPair(companies: string[]): [JournalBrand, JournalBrand] | null {
  if (companies.length !== 2) return null;
  const [a, b] = companies.map(name => brandKeys.find(k => journalBrands[k].name === name));
  return a && b && a !== b ? [a, b] : null;
}

export function linkAttributes(id: JournalBrand, picker = false) {
  const {name, mode, href} = picker && id === 'kuper'
    ? { name: journalBrands.kuper.name, mode: 'partner' as const, href: KUPER_PACKER_APPLY }
    : journalBrands[id];
  const title = id === 'yandex-lavka' ? 'Общая анкета партнёра Яндекс Лавки и Яндекс Еды'
    : id === 'dostavista' ? 'Регистрация с телефона в Москве и Санкт-Петербурге'
    : mode === 'official' ? 'Условия на сайте службы' : 'Перейти к отклику';
  return {
    href, 'data-journal-brand': id, 'data-brand-mode': mode, 'data-brand-name': name,
    title: title + ' · ' + name,
    ...(id === 'yandex-lavka' || id === 'dostavista' ? {'aria-haspopup': 'dialog' as const} : {}),
    ...(mode === 'form'
      ? { 'aria-haspopup': 'dialog' as const }
      : { rel: mode === 'partner' ? 'sponsored nofollow noopener' : 'noopener', target: '_blank' }),
  };
}
