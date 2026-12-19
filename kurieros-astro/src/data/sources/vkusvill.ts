import points from '../vkusvill-points.json';
import type { VacancySource } from '../vacancyTypes';

// A referral point is a location preference, not proof of hiring or an earnings tariff.
const cities = new Map(points.map(({ city, region }) => [city, region]));
export function hasVkusvillDailyEstimate(city: string) {
  const region = cities.get(city);
  return region === 'Москва' || region === 'Московская область';
}
export function vkusvillEstimateLabel(transport: string) {
  return transport === 'auto' ? 'Оценка действующего курьера' : 'Оценка ВкусВилла';
}
export const vkusvillContentDate = '2026-12-19';
const hiringInfo = {
  auto: 'https://vkusvill.ru/job/voditel-kurer-na-svoem-avtomobile.html',
  bicycle: 'https://vkusvill.ru/job/velo-kurer.html',
};

function buildSource(transport: 'auto' | 'bicycle'): VacancySource {
  const auto = transport === 'auto';
  const role = auto ? 'Автокурьер' : 'Велокурьер';
  return {
    id: auto ? 38 : 39,
    slug: auto ? 'vkusvill-auto-courier' : 'vkusvill-bike-courier',
    company: { name: 'ВкусВилл', logo: '/logos/vkusvill.svg' },
    howToTemplate: 'vkusvill_referral',
    incomeCalculator: { mode: 'hidden' },
    content: {
      title: role + ' ВкусВилл — {city}',
      shortDescription: auto
        ? 'Развозите заказы на своём автомобиле. Выберите удобную точку и уточните, открыт ли набор.'
        : 'ВкусВилл выдаёт электровелосипеды. Можно работать и на своём. Наличие уточните на точке.',
      description: auto
        ? 'Вы забираете собранные заказы в магазине или дарксторе ВкусВилла и развозите их покупателям на своей машине. Перед выездом сверьте адреса и примечания к заказам. Продукты перевозите в термосумке и передавайте покупателям по указанным адресам.'
        : 'Забирайте собранные заказы и доставляйте их по району на своём электровелосипеде или на электровелосипеде ВкусВилла. Перед выездом сверьте маршрут и комментарии покупателей.',
      requirements: [
        ...(auto ? [
          'Исправный личный автомобиль и водительское удостоверение.',
          'Уточните у куратора, где можно остановиться для загрузки заказов и получить термосумку.',
        ] : [
          'Выберите свой электровелосипед или электровелосипед ВкусВилла с ограничителем до 25 км/ч.',
          'Согласуйте наличие транспорта на точке и требования к экипировке.',
        ]),
        'Смартфон с доступом в интернет для работы с заказами.',
      ],
      benefits: [
        'Укажите в анкете, из какого магазина или даркстора вам удобно забирать заказы.',
        'Обсудите с куратором, в какие дни и часы нужны курьеры на этой точке.',
      ],
      requiredDocuments: [
        'В анкете укажите фамилию, имя, гражданство, ИНН и телефон.',
        'Перед подключением спросите, как оформить сотрудничество, нужна ли медицинская книжка и какие расходы компенсируют.',
      ],
      labels: [auto ? 'На авто' : 'На электровелосипеде', 'Подбор точки'],
      searchTags: ['ВкусВилл', 'Вкус Вилл', 'доставка продуктов', role, ...(auto ? [] : ['электровелосипед', 'велосипед компании'])],
    },
    defaults: {
      ageFrom: null,
      employmentFormats: ['self_employed'],
      citizenship: 'Уточняется при подключении',
      schedule: 'По согласованию с точкой',
      education: 'Уточняется',
      os: 'Смартфон с интернетом',
    },
    offers: Array.from(cities.keys(), city => {
      // The car estimate comes from a working courier, not the linked job page.
      const moscow = hasVkusvillDailyEstimate(city);
      return {
        city,
        transport,
        transportProvision: auto ? 'own' : 'own_or_company',
        pay: {
          currency: 'RUB',
          ...(moscow
            ? { perShift: { text: auto ? 'от 8 000 ₽ в день' : 'от 6 000 ₽ в день' } }
            : { perOrder: { text: 'Оплата за заказ' } }),
          rate: moscow
            ? `${vkusvillEstimateLabel(transport)} для Москвы и области. Сумма зависит от точки, часов работы и числа доставок.`
            : 'Тариф за заказ уточните у представителя ВкусВилла для выбранной точки.',
          paymentFrequency: moscow ? 'Возможны ежедневные выплаты' : 'Уточняется при подключении',
        },
        sourceUrl: hiringInfo[transport],
        salaryConfidence: moscow && !auto ? 'official' : 'estimated',
        updatedAt: vkusvillContentDate,
        contentUpdatedAt: vkusvillContentDate,
        applyLink: 'lead-form:vkusvill',
        isActive: true,
        applyFlowVerified: false,
        directApplyVerified: false,
      };
    }),
  };
}

export const vkusvillSources = [buildSource('auto'), buildSource('bicycle')];
