import reviewPaths from '../data/searchCtrReview.json';
import { getVacancyTitleOverride, getVacancyTitleExperiment } from '../data/seoExperimentCohorts';
import type { GeneratedJob } from '../data/vacancyTypes';
import { getVacancyCanonicalPath } from './vacancyUrl';
import { getVacancyIndexability } from './vacancyIndexability';
import { isAvailableListing } from './listingEligibility';
import { buildVacancySeoTitle } from './vacancySeoTitle';

// Fixed GSC screen, 20 Sep – 19 Dec 2026. A separate, source-wide factual
// correction covers express:courier. Never add pages based on live CTR.
const selected = new Set(reviewPaths);
export const isFreshCourier = (job: GeneratedJob) => job.sourceSlug === 'ozon-fresh-courier';

type Copy = { role: string; topic: string; details: string };

function getReviewedCopy(job: GeneratedJob): Copy | undefined {
  switch (job.sourceSlug) {
    case 'ozon-fresh-courier':
      return {
        role: 'Курьер Ozon fresh', topic: 'доставка продуктов',
        details: 'Продукты и готовую еду забирают в дарксторе. Уточните у работодателя формат доставки, адрес старта и оплату за заказ.',
      };
    case 'samokat-courier':
      return {
        role: 'Курьер-партнёр Самоката', topic: 'часы доставки и транспорт',
        details: 'Выберите удобные часы доставки. Уточните у партнёра доступные тайм-слоты, условия аренды велосипеда и расчёт дохода.',
      };
    case 'ozon-warehouse-operator':
      return {
        role: 'Оператор склада Ozon', topic: 'упаковка и сортировка',
        details: 'В задачи входят упаковка и сортировка заказов. Уточните адрес склада, продолжительность смены и порядок расчёта оплаты.',
      };
    case 'kuper-order-picker':
      return {
        role: 'Сборщик заказов Купера', topic: 'сборка в магазине',
        details: 'Сборщик находит товары по списку и готовит заказ к выдаче. Уточните адрес магазина, длительность смены и ставку.',
      };
    case 'yandex-go-courier-uzbekistan':
      return {
        role: 'Курьер сервиса Еда в Yandex Go', topic: 'слоты и доход',
        details: 'Пешая доставка заказов. Сверьте условия слотов и расчёт дохода в узбекских сумах с партнёром в вашем городе.',
      };
    case 'tbank-representative':
      return {
        role: 'Представитель Т-Банка', topic: 'встречи с клиентами',
        details: 'Доставка банковских продуктов и консультации. В анкете может быть указан другой город. Уточните, открыт ли местный набор.',
      };
    case 'alfa-bank-representative':
      return {
        role: 'Представитель Альфа-Банка', topic: 'выезд к клиентам',
        details: 'Доставка банковских продуктов и оформление документов. Уточните у банка, открыт ли набор в городе и доступна ли анкета.',
      };
    case 'efin-bank-representative':
      return {
        role: 'Выездной представитель Efin', topic: 'работа с картами',
        details: 'На встречах с клиентами оформляют банковские карты и услуги. Проверьте город в анкете и уточните оплату за встречу.',
      };
    default:
      return undefined;
  }
}

export function reviewedSearchSnippet(job: GeneratedJob, activeOffer: boolean, now: number) {
  const fresh = isFreshCourier(job);
  if (!fresh && !selected.has(getVacancyCanonicalPath(job))) return;
  if (!activeOffer || !isAvailableListing(job, now) || !getVacancyIndexability(job).indexable) return;

  // All assigned titles stay fixed. Only Samokat and Fresh get a factual
  // clarification in the description, logged separately from title adoption.
  const frozen = getVacancyTitleOverride(job.slug);
  if (frozen && !fresh && job.sourceSlug !== 'samokat-courier') return;
  const copy = getReviewedCopy(job);
  if (!copy) return;
  const heading = copy.role + ' · ' + job.location;
  const proposed = heading + ' — ' + copy.topic;
  const title = frozen ?? buildVacancySeoTitle({
    title: job.title, salary: job.salary, customTitle: proposed.length > 70 ? heading : proposed,
  });
  return {
    title,
    description: heading + '. ' + copy.details,
    // Preserve the frozen file and assignment even for corrected pages.
    exception: !getVacancyTitleExperiment(job.slug) ? undefined
      : fresh ? 'fresh-clarification' : 'samokat-description',
  };
}
