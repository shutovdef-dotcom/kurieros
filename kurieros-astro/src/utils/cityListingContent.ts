import type { GeneratedJob } from '../data/vacancyTypes';
import type { CityInventory } from './cityListingInventory';
import type { CitySeoCluster } from './citySeoClusters';
import { buildVacancyCountText, type City } from './cityListingPage';
import { humanJoin, parseSalary } from './format';
import { getCityShiftRates, KUPER_RATES_UPDATED_AT } from './kuperCityRates';
import { getYandexCityShiftRates, YANDEX_RATES_UPDATED_AT } from './yandexCityRates';

const companies = (rows: GeneratedJob[]) =>
  humanJoin([...new Set(rows.map(row => row.company.split(' (')[0]))].slice(0, 3));

/** Ignore daily rates, per-order payments and open-ended monthly minimums. */
export function cityMonthlyCeiling(rows: readonly GeneratedJob[]): number {
  return rows.reduce((max, row) => {
    if (!/^до\s+[\d\s]+\s+\S+\/мес$/iu.test(row.salary) || row.applyLink === 'lead-form:vkusvill') return max;
    return Math.max(max, parseSalary(row.salary));
  }, 0);
}

export function buildCityContent(
  city: Pick<City, 'prep' | 'name'>, inventory: CityInventory, cluster?: CitySeoCluster,
) {
  const { couriers, bank, other, jobs } = inventory;
  // Some partner feeds only supply a nominative place name, with no declension.
  const place = city.prep === 'в ' + city.name ? ' — ' + city.name : ' ' + city.prep;
  const courierCount = buildVacancyCountText(couriers.length);
  const empty = 'Курьерских вакансий в каталоге пока нет.';
  const bankLead = 'Представители встречаются с клиентами и доставляют банковские продукты. Уточните город набора до отклика.';
  const roleNames = humanJoin([...new Set(other.flatMap(job => job.roleTitle ? [job.roleTitle] : []))].slice(0, 3))
    .toLowerCase();
  const remoteOnly = jobs.length > 0 && jobs.every(job => job.transport === 'remote');
  const alternatives = bank.length
    ? 'Есть выездная работа с банковскими продуктами (' + companies(bank) + ').'
    : remoteOnly ? 'Доступна удалённая работа (' + companies(other) + ').'
    : other.length ? 'Другие предложения — ' + (roleNames || companies(other)) + '.'
    : 'Посмотрите варианты в других городах.';
  const intro = couriers.length
    ? courierCount + ' для курьеров'
    : empty;
  const warehouseRoles = cluster?.kind === 'warehouse' && !couriers.length
    ? other.filter(row => cluster.appliesToSourceSlugs?.includes(row.sourceSlug)) : [];
  const warehouse = warehouseRoles.length > 0;
  const primary = couriers.length ? couriers : warehouse ? warehouseRoles : bank.length ? bank : other;
  const keepCluster = warehouse || (cluster?.kind === 'city-jobs' && jobs.length > 0
    && (cluster.growthCohort || couriers.length > 0));
  const h1 = keepCluster && cluster ? cluster.h1
    : couriers.length ? 'Работа курьером' + place
    : bank.length ? 'Работа представителем банка' + place
    : remoteOnly ? 'Удалённая работа' + place
    : jobs.length ? 'Работа и вакансии' + place : 'Поиск работы' + place;
  const title = keepCluster && cluster ? cluster.title
    : h1 + (couriers.length && h1.length < 45 && !place.startsWith(' — ') ? ' — ' + courierCount : '') + ' | КурьерОк';
  const courierLead = intro + place + ' (' + companies(couriers) + ').';
  const description = couriers.length
    ? [courierLead,
      couriers.some(row => row.applyLink === 'lead-form:vkusvill')
        ? 'Набор и доступность точки ВкусВилла уточните при отклике.'
        : 'Сравните транспорт, график и оплату перед откликом.'].join(' ')
    : 'Работа' + place + '. ' + empty + ' ' + alternatives;
  const faqItems = [
    {
      question: 'Есть ли вакансии для курьеров?',
      answer: couriers.length ? courierLead : empty,
    },
    {
      question: bank.length && !couriers.length ? 'Чем занимается представитель банка?' : 'Что проверить до отклика?',
      answer: bank.length && !couriers.length ? bankLead
        : 'Уточните место работы, график, способ оформления и период, за который указана оплата.',
    },
  ];
  return { h1, title, description, intro, primary, faqItems, keepCluster };
}

export function cityRateInputs(couriers: readonly GeneratedJob[], cityName: string) {
  // The local pay table must only project roles that are actually offered.
  const kuperRates = couriers.some(job => job.sourceSlug.startsWith('kuper-'))
    ? getCityShiftRates(cityName) : null;
  const yandexRates = !kuperRates && couriers.some(job => job.sourceSlug === 'yandex-eda-courier')
    ? getYandexCityShiftRates(cityName) : null;
  const allRates = kuperRates ?? yandexRates;
  const cityRates = allRates ? {
    auto: couriers.some(job => job.transport === 'auto' &&
      (kuperRates ? job.sourceSlug === 'kuper-auto-courier' : job.sourceSlug === 'yandex-eda-courier'))
      ? allRates.auto : undefined,
    footBike: couriers.some(job => ['foot', 'bicycle'].includes(job.transport) &&
      (kuperRates ? job.sourceSlug.startsWith('kuper-') : job.sourceSlug === 'yandex-eda-courier'))
      ? allRates.footBike : undefined,
  } : null;
  const rateSource: 'kuper' | 'yandex' | 'vacancies' = kuperRates
    ? 'kuper'
    : yandexRates
      ? 'yandex'
      : 'vacancies';
  const rateUpdatedAt = kuperRates ? KUPER_RATES_UPDATED_AT : YANDEX_RATES_UPDATED_AT;
  return { cityRates, rateSource, rateUpdatedAt };
}
