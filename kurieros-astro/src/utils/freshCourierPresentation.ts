import type { GeneratedJob } from '../data/vacancyTypes';
import { FRESH_TITLE_TEST_INCOME_NOTE } from '../data/seoTitleIncome';
import { isFreshCourier } from './searchCtr';

// The provider accepts customer=express and vacancy=courier. Keep all IDs,
// routing and analytics intact. The legacy transport key is not a hiring term.
export function presentFreshCourier(job: GeneratedJob): GeneratedJob {
  if (!isFreshCourier(job)) return job;
  return {
    ...job,
    shortDescription: 'Доставка продуктов и готовой еды из даркстора. Формат доставки уточните у работодателя.',
    description: 'Курьер забирает собранный заказ в дарксторе Ozon fresh и доставляет его покупателю. Пешая доставка для этой точки не подтверждена. Уточните у работодателя, какой транспорт подходит и нужен ли собственный. ' + FRESH_TITLE_TEST_INCOME_NOTE,
    details: {
      ...job.details,
      schedule: 'Уточните доступные часы у работодателя',
      payment_freq: 'Сроки зависят от условий договора',
      transport_provision: 'Согласуйте транспорт для выбранной точки',
    },
    requirements: [
      'Уточните у работодателя, открыт ли набор в вашем городе и на какой точке можно начать.',
      'Перед первой доставкой согласуйте транспорт и порядок получения заказов.',
    ],
    requiredDocuments: [
      'Проверьте, какие документы нужны для оформления и требуется ли действующая медицинская книжка.',
      'Если для доставки нужен автомобиль, уточните требования к водительскому удостоверению и стажу.',
    ],
    benefits: [
      'Заказ собирают сотрудники даркстора. Курьер получает готовые пакеты для передачи покупателю.',
      'Условия предоставления транспорта зависят от выбранной точки. Уточните их при отклике.',
    ],
  };
}

export const freshCourierSteps = [
  { name: 'Проверьте адрес', text: 'Уточните, на каком дарксторе идёт набор и где начинается маршрут.' },
  { name: 'Согласуйте способ доставки', text: 'Спросите, какой транспорт нужен на выбранной точке и кто несёт расходы на его использование.' },
  { name: 'Сверьте условия договора', text: 'До выхода на маршрут согласуйте график, документы, тарифы и сроки выплат.' },
];
