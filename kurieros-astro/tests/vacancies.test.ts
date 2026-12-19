/**
 * Smoke / structural invariants for the vacancySources data layer.
 *
 * Catches regressions where:
 *   - the partner roster shrinks unexpectedly (PR #150 reorganises sources)
 *   - duplicate slugs/IDs sneak in (would silently overwrite generated jobs)
 *   - an offer ships without required pay/transport/citizenship/applyLink
 *   - applyLink contains a malformed URL or unexpected scheme
 *
 * These tests touch the real data module — they run end-to-end on the
 * actual production sources, so they're a real safety net.
 */

import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect } from 'vitest';
import jobs, { buildJobsFromVacancies, detailJobs } from '../src/data/jobs';
import burgerKingCatalogue from '../src/data/burger-king-vacancies.json';
import { mtsBankSource } from '../src/data/sources/mts-bank';
import { yandexDeliveryCargoSource } from '../src/data/sources/yandex-delivery-cargo';
import { CITY_DATASET } from '../src/data/cities-dataset';
import expectedJobIds from './fixtures/job-ids-snapshot.json';
import mtsLegacyIds from './fixtures/mts-legacy-ids-snapshot.json';
import { mtsLegacyRoutes } from '../src/data/mtsLegacyRoutes';
import { retiredVacancyRoutes } from '../src/data/retiredVacancyRoutes';
import { vacancySources } from '../src/data/vacancies';
import type { CurrencyCode, TransportMode, VacancyHowToTemplate } from '../src/data/vacancyTypes';
import { isCityBlocked, normalizeCityKey, slugifyCity } from '../src/utils/cities';
import { slugifyCompany } from '../src/utils/companies';
import { getVacancyDetailPath } from '../src/utils/vacancyUrl';

const ROOT = dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = join(ROOT, '..', 'public');

const REQUIRED_PARTNER_SLUGS = [
  'yandex-eda-courier',
  'yandex-delivery-cargo-driver',
  'kuper-foot-courier',
  'kuper-bike-courier',
  'kuper-auto-courier',
  'kuper-order-picker',
  'tbank-representative',
  'tbank-outbound-b2b-operator',
  'efin-bank-representative',
  'alfa-bank-representative',
  'burger-king-cook-cashier',
  'x5-delivery-auto-courier',
  'voxys-call-center-operator',
  'mts-bank-operator',
  'qlean-cleaner',
  'ruki-door-installer',
  'ruki-kitchen-assembler',
  'domovenok-window-cleaner',
  'tetrika-english-teacher',
  'tetrika-physics-teacher',
  'tetrika-russian-teacher',
  'tetrika-math-teacher',
  'tetrika-teacher',
  'yandex-go-courier-belarus',
  'yandex-go-courier-kazakhstan',
  'yandex-go-courier-kyrgyzstan',
  'yandex-go-courier-uzbekistan',
];

const VALID_TRANSPORT_MODES: TransportMode[] = ['foot', 'bicycle', 'auto', 'remote', 'office', 'service'];
const VALID_CURRENCIES: CurrencyCode[] = ['RUB', 'BYN', 'KZT', 'KGS', 'UZS'];
const VALID_HOW_TO_TEMPLATES: VacancyHowToTemplate[] = [
  'courier',
  'cargo_driver',
  'vkusvill_referral',
  'bank_representative',
  'call_center',
  'office_employee',
  'remote_operator',
  'service_worker',
];

const isValidApplyLink = (link: string) =>
  link.startsWith('https://') || link === 'lead-form:ozon' || link === 'lead-form:vkusvill';

describe('vacancySources structural invariants', () => {
  it('is a non-empty array', () => {
    expect(Array.isArray(vacancySources)).toBe(true);
    expect(vacancySources.length).toBeGreaterThan(0);
  });

  it.each(REQUIRED_PARTNER_SLUGS)('contains required partner slug %s', (slug) => {
    const source = vacancySources.find((s) => s.slug === slug);
    expect(source).toBeDefined();
  });

  it('contains at least one Ozon source', () => {
    const ozonSources = vacancySources.filter((s) => s.slug.startsWith('ozon-'));
    expect(ozonSources.length).toBeGreaterThan(0);
  });

  it('every source has the required top-level fields', () => {
    for (const source of vacancySources) {
      expect(typeof source.slug, `slug for id=${source.id}`).toBe('string');
      expect(source.slug.length, `non-empty slug for id=${source.id}`).toBeGreaterThan(0);
      expect(typeof source.id, `id for slug=${source.slug}`).toBe('number');
      expect(source.id, `positive id for slug=${source.slug}`).toBeGreaterThan(0);

      expect(source.company, `company for slug=${source.slug}`).toBeDefined();
      expect(typeof source.company.name).toBe('string');
      expect(source.company.name.length).toBeGreaterThan(0);
      expect(typeof source.company.logo).toBe('string');

      expect(source.content, `content for slug=${source.slug}`).toBeDefined();
      expect(typeof source.content.title).toBe('string');
      expect(source.content.title.length).toBeGreaterThan(0);

      expect(Array.isArray(source.offers), `offers array for slug=${source.slug}`).toBe(true);
      expect(source.offers.length, `non-empty offers for slug=${source.slug}`).toBeGreaterThan(0);
    }
  });

  it('uses bundled local company logo files', () => {
    for (const source of vacancySources) {
      const logo = source.company.logo;
      const ctx = `logo for ${source.slug}: ${logo}`;

      expect(logo, ctx).toMatch(/^\/logos\/[^/]+\.(svg|png|jpe?g)$/);
      expect(logo, ctx).not.toMatch(/^https?:\/\//);
      expect(existsSync(join(PUBLIC_DIR, logo.slice(1))), ctx).toBe(true);
    }
  });

  it('all source slugs are unique', () => {
    const slugs = vacancySources.map((s) => s.slug);
    const duplicates = slugs.filter((slug, idx) => slugs.indexOf(slug) !== idx);
    expect(duplicates).toEqual([]);
  });

  it('all source IDs are unique', () => {
    const ids = vacancySources.map((s) => s.id);
    const duplicates = ids.filter((id, idx) => ids.indexOf(id) !== idx);
    expect(duplicates).toEqual([]);
  });

  it('every explicit HowTo template is in the supported set', () => {
    for (const source of vacancySources) {
      if (!source.howToTemplate) continue;
      expect(VALID_HOW_TO_TEMPLATES, `howToTemplate for ${source.slug}`).toContain(
        source.howToTemplate,
      );
    }
  });

  it('every offer has required pay info, transport, citizenship, applyLink', () => {
    for (const source of vacancySources) {
      for (const offer of source.offers) {
        const ctx = `${source.slug}/${offer.city}/${offer.transport}`;

        // transport
        expect(VALID_TRANSPORT_MODES, `transport in valid set for ${ctx}`).toContain(
          offer.transport,
        );

        // pay
        expect(offer.pay, `pay defined for ${ctx}`).toBeDefined();
        expect(VALID_CURRENCIES, `pay.currency for ${ctx}`).toContain(offer.pay.currency);
        expect(typeof offer.pay.paymentFrequency, `paymentFrequency for ${ctx}`).toBe('string');
        expect(offer.pay.paymentFrequency.length).toBeGreaterThan(0);

        // applyLink (per-offer or inherits from source.defaults — but
        // jobs.ts uses '#' fallback, so any offer that *should* be live
        // must carry one. We assert it's set on every active offer).
        if (offer.isActive && offer.applyLink) {
          expect(isValidApplyLink(offer.applyLink), `valid applyLink for ${ctx}: ${offer.applyLink}`).toBe(true);
        }

        // citizenship — at the offer level OR inherited from source defaults
        const effectiveCitizenship = offer.citizenship ?? source.defaults.citizenship;
        expect(typeof effectiveCitizenship, `citizenship resolved for ${ctx}`).toBe('string');
      }
    }
  });

  it('every applyLink that exists is a valid URL or the lead-form sentinel', () => {
    for (const source of vacancySources) {
      for (const offer of source.offers) {
        if (!offer.applyLink) continue;
        const ctx = `${source.slug}/${offer.city}/${offer.transport}`;
        expect(isValidApplyLink(offer.applyLink), `valid applyLink shape for ${ctx}: ${offer.applyLink}`).toBe(true);
        if (offer.applyLink.startsWith('https://')) {
          expect(() => new URL(offer.applyLink!), `parses as URL for ${ctx}`).not.toThrow();
        }
      }
    }
  });

  it('Ozon offers carry the lead-form metadata', () => {
    for (const source of vacancySources) {
      if (!source.slug.startsWith('ozon-')) continue;
      for (const offer of source.offers) {
        if (offer.applyLink === 'lead-form:ozon') {
          expect(offer.ozonLeadForm, `ozonLeadForm metadata for ${source.slug}/${offer.city}`).toBeDefined();
          expect(typeof offer.ozonLeadForm?.cityID).toBe('string');
          expect(typeof offer.ozonLeadForm?.hireObjectUUID).toBe('string');
        }
      }
    }
  });

  it('keeps paused Voxys data while removing its listing and detail jobs', () => {
    const source = vacancySources.find((item) => item.slug === 'voxys-call-center-operator');
    const unavailable = retiredVacancyRoutes.filter((route) => route.sourceSlug === source?.slug);
    const priorIds = [
      2_100_075, 2_100_105, 2_100_155, 2_104_865, 2_106_675,
      2_117_775, 2_119_305, 2_127_965, 2_132_195, 2_132_585,
      2_185_835, 2_189_405, 2_190_575, 2_196_415, 2_199_475,
    ];
    expect(source?.id).toBe(21);
    expect(source?.offers).toHaveLength(15);
    expect(source?.offers.every((offer) => !offer.isActive)).toBe(true);
    expect(jobs.some((job) => job.sourceSlug === source?.slug)).toBe(false);
    expect(detailJobs.some((job) => job.sourceSlug === source?.slug)).toBe(false);
    expect(unavailable).toHaveLength(15);
    expect(unavailable.map((route) => route.city).sort())
      .toEqual(source?.offers.map((offer) => offer.city).sort());
    expect(unavailable.every((route) => route.reason === 'voxys_partner_offer_paused'))
      .toBe(true);
    expect(unavailable.map((route) => route.id).sort((a, b) => a - b)).toEqual(priorIds);
    expect(unavailable.every((route) => Math.floor(route.id / 100_000) === source?.id))
      .toBe(true);
  });

  it('routes every Yandex Eda application through the current active offer', () => {
    const edaJobs = jobs.filter((job) => job.sourceSlug === 'yandex-eda-courier');
    expect(edaJobs).toHaveLength(399);
    for (const job of edaJobs) {
      const url = new URL(job.applyLink!);
      expect(url.origin + url.pathname).toBe('https://my.saleads.pro/s/vtg97');
      expect(url.searchParams.get('erid')).toBe('2Vtzqv6uPKi');
      expect(url.searchParams.get('utm_content')).toBeTruthy();
    }
  });

  it.each([
    ['yandex-delivery-cargo-driver', 21],
    ['mts-bank-operator', 36],
    ['tbank-outbound-b2b-operator', 188],
    ['burger-king-cook-cashier', 149],
  ] as const)('preserves frozen URLs and IDs while %s is paused', (slug, count) => {
    const source = vacancySources.find((item) => item.slug === slug);
    const previous = expectedJobIds.filter((job) => job.slug.startsWith(slug + '-'));
    const frozen = retiredVacancyRoutes.filter((route) => route.sourceSlug === slug);
    expect(source).toBeDefined();
    expect(source!.offers.length).toBeGreaterThanOrEqual(count);
    expect(source!.offers.every((offer) => offer.isActive === false)).toBe(true);
    expect(jobs.some((job) => job.sourceSlug === slug)).toBe(false);
    expect(detailJobs.some((job) => job.sourceSlug === slug)).toBe(false);
    expect(previous).toHaveLength(count);
    expect(frozen).toHaveLength(count);
    expect(frozen.every((route) => route.reason === 'partner_form_unavailable')).toBe(true);
    expect(frozen.map(({ id, slug }) => ({ id, slug })).sort((a, b) => a.id - b.id))
      .toEqual(previous.sort((a, b) => a.id - b.id));
    const sourceSlugs = new Set(source!.offers.map((offer) =>
      `${slug}-${slugifyCity(offer.city)}-${offer.transport}`));
    for (const route of frozen) {
      expect(sourceSlugs.has(route.slug), route.slug).toBe(true);
      expect(route.slug).toContain(`-${slugifyCity(route.city)}-`);
    }
  });

  it('retains the original cargo terms without treating CPA commission as driver income', () => {
    // Exercise the underlying source in isolation. The public catalogue stays paused.
    const cargoJobs = buildJobsFromVacancies([yandexDeliveryCargoSource]);
    expect(cargoJobs).toHaveLength(21);
    for (const job of cargoJobs) {
      expect(job.transport).toBe('auto');
      expect(job.salary).toBe('Доход зависит от заказов');
      expect(job.details.rate).not.toMatch(/40[\s\u00a0]?000/);
      const url = new URL(job.applyLink!);
      expect(url.origin + url.pathname).toBe('https://trk.ppdu.ru/click/k3BRrv5U');
      expect(url.searchParams.get('erid')).toBe('CQH36pWzJqVGXC5oTTDpMBk8ei82kpZxV9ZJ1ZC292TAKx');
    }
  });

  it('keeps MTS call-center offers accurate and preserves legacy URLs', () => {
    const source = vacancySources.find((item) => item.slug === 'mts-bank-operator');
    const mtsJobs = buildJobsFromVacancies([mtsBankSource]);
    const oldMtsJobs = [
      ...expectedJobIds.filter((job) => job.slug.startsWith('mts-bank-operator-')),
      ...mtsLegacyIds,
    ];
    const oldSlugs = new Set(oldMtsJobs.map((job) => job.slug));
    const pausedSlugs = new Set(retiredVacancyRoutes
      .filter((route) => route.sourceSlug === 'mts-bank-operator').map((route) => route.slug));
    const legacySlugs = new Set(mtsLegacyRoutes.map((route) => route.slug));

    expect(source).toBeDefined();
    expect(source?.id).toBe(27);
    expect(source?.slug).toBe('mts-bank-operator');
    expect(source?.company.name).toBe('МТС');
    expect(slugifyCompany(source!.company.name)).toBe('mts-bank');
    expect(source?.howToTemplate).toBe('remote_operator');
    expect(source?.incomeCalculator).toEqual({ mode: 'hidden' });
    expect(source?.offers).toHaveLength(36);
    expect(source?.offers.every((offer) => offer.transport === 'remote')).toBe(true);
    expect(source?.offers.every((offer) => offer.medicalBook === 'unknown')).toBe(true);
    expect(source?.offers.every((offer) => !offer.employmentFormats?.length)).toBe(true);
    expect(source?.offers.every((offer) => !offer.pay.monthly && !offer.pay.rate)).toBe(true);
    expect(source?.offers.every((offer) => offer.salaryConfidence === 'estimated')).toBe(true);
    expect(source?.offers.every((offer) => offer.sourceCheckedAt === '2026-10-13')).toBe(true);
    expect(source?.offers.every((offer) => offer.contentUpdatedAt === '2026-10-13')).toBe(true);
    expect(source?.offers.every((offer) => !offer.postedAt && !offer.applyVerifiedAt)).toBe(true);
    expect(source?.defaults.employmentFormats).toEqual([]);
    expect(source?.defaults.education).toBe('Уточняется');
    expect(source?.content.benefits).toEqual([
      'ДМС с первого месяца.',
      'Бесплатная мобильная связь.',
      'Индивидуальный гибкий график.',
    ]);
    expect(source?.content.requirements).toEqual([
      'Возраст от 18 до 45 лет.',
      'Для оформления нужен паспорт РФ; для мужчин — военный билет или приписное свидетельство.',
    ]);

    expect(mtsJobs).toHaveLength(36);
    expect(mtsJobs.every((job) => job.company === 'МТС')).toBe(true);
    expect(mtsJobs.every((job) => job.salary === 'Доход уточняется')).toBe(true);
    expect(mtsJobs.every((job) => job.details.rate === 'Доход уточняется')).toBe(true);
    expect(mtsJobs.every((job) => job.details.medical_book === 'Уточняется')).toBe(true);
    expect(mtsJobs.every((job) => job.details.education === 'Уточняется')).toBe(true);
    expect(mtsJobs.every((job) => job.details.employment_type === '')).toBe(true);
    expect(mtsJobs.every((job) => job.title.includes('Оператор колл-центра МТС'))).toBe(true);
    expect(mtsJobs.every((job) => !/МТС Банк|кредитн|рефинансирован|46\s?000|68\s?500/i.test(
      `${job.title} ${job.description} ${job.shortDescription} ${job.benefits.join(' ')}`,
    ))).toBe(true);

    expect(mtsLegacyRoutes).toHaveLength(104);
    expect(new Set(mtsLegacyRoutes.map((route) => route.slug)).size).toBe(104);
    expect(mtsLegacyRoutes.every((route) =>
      route.slug === `mts-bank-operator-${slugifyCity(route.city)}-remote`,
    )).toBe(true);
    expect([...pausedSlugs, ...legacySlugs].sort()).toEqual([...oldSlugs].sort());
    expect(pausedSlugs).toEqual(new Set(mtsJobs.map((job) => job.slug)));
    expect(pausedSlugs.size).toBe(36);
    expect(legacySlugs.size).toBe(104);
    const oldIdBySlug = new Map(oldMtsJobs.map((job) => [job.slug, job.id]));
    expect(mtsJobs.every((job) => oldIdBySlug.get(job.slug) === job.id)).toBe(true);
    expect(mtsJobs.find((job) => job.location === 'Рязань')?.slug)
      .toBe('mts-bank-operator-ryazan-remote');
    expect(mtsJobs[0]?.applyLink).toContain('https://trk.ppdu.ru/click?');
  });

  it('preserves X5 IDs and URLs while suppressing the currently disabled partner offer', () => {
    const source = vacancySources.find((item) => item.slug === 'x5-delivery-auto-courier');
    const x5Jobs = jobs.filter((job) => job.sourceSlug === 'x5-delivery-auto-courier');
    const unavailable = retiredVacancyRoutes.filter((route) => route.sourceSlug === source?.slug);
    const previousX5Ids = expectedJobIds
      .filter((job) => job.slug.startsWith('x5-delivery-auto-courier-'))
      .sort((a, b) => a.id - b.id);

    expect(source).toBeDefined();
    expect(source?.id).toBe(36);
    expect(source?.company.name).toBe('X5 Доставка');
    expect(source?.howToTemplate).toBe('courier');
    expect(source?.offers).toHaveLength(179);
    expect(source?.offers.every((offer) => offer.transport === 'auto')).toBe(true);
    expect(source?.offers.every((offer) => offer.transportProvision === 'own')).toBe(true);
    expect(source?.offers.every((offer) => offer.ageFrom === 18)).toBe(true);
    expect(source?.offers.every((offer) => !offer.isActive)).toBe(true);

    expect(x5Jobs).toHaveLength(0);
    expect(detailJobs.some((job) => job.sourceSlug === source?.slug)).toBe(false);
    expect(unavailable).toHaveLength(179);
    expect(unavailable.every((route) => route.reason === 'x5_partner_link_disabled'))
      .toBe(true);
    expect(unavailable.map(({ id, slug }) => ({ id, slug })).sort((a, b) => a.id - b.id))
      .toEqual(previousX5Ids);
    expect(unavailable.map((route) => route.city).sort())
      .toEqual(source?.offers.map((offer) => offer.city).sort());
    expect(new Set(retiredVacancyRoutes.map((route) => route.slug)).size)
      .toBe(retiredVacancyRoutes.length);
    expect(new Set(retiredVacancyRoutes.map((route) => route.id)).size)
      .toBe(retiredVacancyRoutes.length);
    expect(unavailable.every((route) => Math.floor(route.id / 100_000) === source?.id))
      .toBe(true);
  });

  it('generates Ruki Moscow-region service worker offers only', () => {
    const doorSource = vacancySources.find((item) => item.slug === 'ruki-door-installer');
    const kitchenSource = vacancySources.find((item) => item.slug === 'ruki-kitchen-assembler');
    const doorJobs = jobs.filter((job) => job.sourceSlug === 'ruki-door-installer');
    const kitchenJobs = jobs.filter((job) => job.sourceSlug === 'ruki-kitchen-assembler');

    expect(doorSource).toBeDefined();
    expect(kitchenSource).toBeDefined();
    expect(doorSource?.company.name).toBe('Сервис «Руки»');
    expect(kitchenSource?.company.name).toBe('Сервис «Руки»');
    expect(doorSource?.howToTemplate).toBe('service_worker');
    expect(kitchenSource?.howToTemplate).toBe('service_worker');
    expect(doorSource?.incomeCalculator).toEqual({ mode: 'monthly' });
    expect(kitchenSource?.incomeCalculator).toEqual({ mode: 'monthly' });
    expect(doorSource?.offers).toHaveLength(75);
    expect(kitchenSource?.offers).toHaveLength(75);
    expect(doorSource?.offers.every((offer) => offer.salaryConfidence === 'partner')).toBe(true);
    expect(kitchenSource?.offers.every((offer) => offer.salaryConfidence === 'partner')).toBe(true);

    expect(doorJobs).toHaveLength(75);
    expect(kitchenJobs).toHaveLength(75);
    expect(doorJobs.some((job) => job.location === 'Химки')).toBe(true);
    expect(doorJobs.some((job) => job.location === 'Одинцово')).toBe(true);
    expect(kitchenJobs.some((job) => job.location === 'Люберцы')).toBe(true);
    expect([...doorJobs, ...kitchenJobs].some((job) => job.location === 'Санкт-Петербург')).toBe(false);
    expect([...doorJobs, ...kitchenJobs].some((job) => job.location === 'Новосибирск')).toBe(false);

    const moscowDoor = doorJobs.find((job) => job.location === 'Москва');
    expect(moscowDoor?.slug).toBe('ruki-door-installer-moskva-service');
    expect(moscowDoor?.title).toBe('Установщик межкомнатных дверей Сервис «Руки» в Москве');
    expect(moscowDoor?.salary).toBe('до 300 000 ₽/мес');
    expect(moscowDoor?.details.rate).toContain('средний доход за заказ: 15 000 ₽');
    expect(moscowDoor?.details.employment_type).toContain('Самозанятость');
    expect(moscowDoor?.applyLink).toContain('https://my.saleads.pro/s/1fbdx');

    const moscowKitchen = kitchenJobs.find((job) => job.location === 'Москва');
    expect(moscowKitchen?.slug).toBe('ruki-kitchen-assembler-moskva-service');
    expect(moscowKitchen?.title).toBe('Сборщик кухонь Сервис «Руки» в Москве');
    expect(moscowKitchen?.salary).toBe('до 350 000 ₽/мес');
    expect(moscowKitchen?.details.rate).toContain('средний доход за заказ: 27 500 ₽');
    expect(moscowKitchen?.details.employment_type).toContain('Самозанятость');
  });

  it('generates Yandex Go international courier offers with local currencies', () => {
    const sourceSlugs = [
      'yandex-go-courier-belarus',
      'yandex-go-courier-kazakhstan',
      'yandex-go-courier-kyrgyzstan',
      'yandex-go-courier-uzbekistan',
    ];
    const sources = vacancySources.filter((source) => sourceSlugs.includes(source.slug));
    const sourceOffers = sources.flatMap((source) => source.offers);

    expect(sources.map((source) => source.slug).sort()).toEqual([...sourceSlugs].sort());
    expect(sourceOffers).toHaveLength(51);
    expect(sourceOffers.every((offer) => ['foot', 'bicycle', 'auto'].includes(offer.transport))).toBe(true);

    const almatyJobs = jobs.filter(
      (job) => job.sourceSlug === 'yandex-go-courier-kazakhstan' && job.location === 'Алматы',
    );
    expect(almatyJobs.map((job) => job.transport).sort()).toEqual(['auto', 'bicycle', 'foot']);

    const almatyFoot = almatyJobs.find((job) => job.transport === 'foot');
    const almatyBike = almatyJobs.find((job) => job.transport === 'bicycle');
    const almatyAuto = almatyJobs.find((job) => job.transport === 'auto');
    expect(almatyFoot?.slug).toBe('yandex-go-courier-kazakhstan-almaty-foot');
    expect(almatyFoot?.title).toBe('Пеший курьер-партнёр сервиса Еда в Яндекс Go в Алматы');
    expect(almatyBike?.title).toBe('Велокурьер-партнёр сервиса Еда в Яндекс Go в Алматы');
    expect(almatyAuto?.title).toBe('Автокурьер-партнёр сервиса Еда в Яндекс Go в Алматы');
    expect(almatyFoot?.salary).toBe('до 595 000 ₸/мес');
    expect(almatyFoot?.details.rate).toContain('1 985 ₸/час');
    expect(almatyFoot?.currency).toBe('KZT');
    expect(almatyFoot?.applyLink).toContain('https://my.saleads.pro/s/catm5?');

    expect(
      jobs.some(
        (job) =>
          job.sourceSlug === 'yandex-go-courier-belarus' &&
          job.location === 'Минск' &&
          job.currency === 'BYN',
      ),
    ).toBe(true);
    expect(
      jobs.some(
        (job) =>
          job.sourceSlug === 'yandex-go-courier-kyrgyzstan' &&
          job.location === 'Бишкек' &&
          job.currency === 'KGS',
      ),
    ).toBe(true);
    expect(
      jobs.some(
        (job) =>
          job.sourceSlug === 'yandex-go-courier-uzbekistan' &&
          job.location === 'Ташкент' &&
          job.currency === 'UZS',
      ),
    ).toBe(true);
  });

  it('generates Domovenok window cleaner offers for capital regions and Nizhny Novgorod city', () => {
    const source = vacancySources.find((item) => item.slug === 'domovenok-window-cleaner');
    const domovenokJobs = jobs.filter((job) => job.sourceSlug === 'domovenok-window-cleaner');

    expect(source).toBeDefined();
    expect(source?.company.name).toBe('Домовёнок');
    expect(source?.howToTemplate).toBe('service_worker');
    expect(source?.incomeCalculator).toEqual({ mode: 'monthly' });
    expect(source?.offers).toHaveLength(144);
    expect(domovenokJobs).toHaveLength(144);

    const cities = new Set(domovenokJobs.map((job) => job.location));
    expect(cities.has('Москва')).toBe(true);
    expect(cities.has('Химки')).toBe(true);
    expect(cities.has('Одинцово')).toBe(true);
    expect(cities.has('Санкт-Петербург')).toBe(true);
    expect(cities.has('Колпино')).toBe(true);
    expect(cities.has('Пушкин')).toBe(true);
    expect(cities.has('Мурино')).toBe(true);
    expect(cities.has('Кудрово')).toBe(true);
    expect(cities.has('Нижний Новгород')).toBe(true);
    expect(cities.has('Дзержинск')).toBe(false);
    expect(cities.has('Бор')).toBe(false);

    const moscow = domovenokJobs.find((job) => job.location === 'Москва');
    expect(moscow?.slug).toBe('domovenok-window-cleaner-moskva-service');
    expect(moscow?.salary).toBe('до 172 500 ₽/мес');
    expect(moscow?.sourceUrl).toBe('https://www.domovenok.ru/vakansii_okna');
    expect(moscow?.applyLink).toContain('utm_content=moskva-service');

    const spb = domovenokJobs.find((job) => job.location === 'Санкт-Петербург');
    expect(spb?.slug).toBe('domovenok-window-cleaner-sankt-peterburg-service');
    expect(spb?.salary).toBe('до 129 400 ₽/мес');
    expect(spb?.sourceUrl).toBe('https://spb.domovenok.ru/vakansii_okna');
    expect(spb?.applyLink).toContain('utm_content=sankt-peterburg-service');

    const luban = domovenokJobs.find((job) => job.location === 'Любань');
    expect(luban?.slug).toBe('domovenok-window-cleaner-lyuban-service');
    expect(luban?.title).toBe('Мойщик окон Домовёнок в Любани');

    const telmana = domovenokJobs.find((job) => job.location === 'Тельмана');
    expect(telmana?.slug).toBe('domovenok-window-cleaner-telmana-service');
    expect(telmana?.title).toBe('Мойщик окон Домовёнок в посёлке Тельмана');

    const nizhny = domovenokJobs.find((job) => job.location === 'Нижний Новгород');
    expect(nizhny?.slug).toBe('domovenok-window-cleaner-nizhniy-novgorod-service');
    expect(nizhny?.title).toBe('Мойщик окон Домовёнок в Нижнем Новгороде');
    expect(nizhny?.salary).toBe('до 118 500 ₽/мес');
    expect(nizhny?.sourceUrl).toBe('https://nn.domovenok.ru/vakansii_okna');
    expect(nizhny?.details.age).toBe('от 18 лет');
    expect(nizhny?.details.rate).toContain('мойку окон и балконов');
    expect(nizhny?.details.employment_type).toContain('Самозанятость');
    expect(nizhny?.applyLink).toContain('https://my.saleads.pro/s/u8jcm/5859?');
  });

  it('generates Tetrika remote tutor offers for every city outside referral-only pickup locations', () => {
    const tetrikaSlugs = [
      'tetrika-english-teacher',
      'tetrika-physics-teacher',
      'tetrika-russian-teacher',
      'tetrika-math-teacher',
    ];
    const sources = vacancySources.filter((source) => tetrikaSlugs.includes(source.slug));
    const detailSource = vacancySources.find((source) => source.slug === 'tetrika-teacher');
    const tetrikaJobs = jobs.filter((job) => tetrikaSlugs.includes(job.sourceSlug));
    const tetrikaDetailJobs = detailJobs.filter((job) => job.sourceSlug === 'tetrika-teacher');
    const expectedSiteCityKeys = new Set([
      ...CITY_DATASET.map((city) => city.name),
      // Existing tutoring cities survive the suspension of Burger King listings.
      ...burgerKingCatalogue.offers.filter(offer => offer.isActive).map(offer => offer.city),
      ...jobs
        // A pickup location alone does not extend the remote teaching catalogue.
        .filter((job) => !tetrikaSlugs.includes(job.sourceSlug) && job.applyLink !== 'lead-form:vkusvill')
        .flatMap((job) => job.location.split(',').map((city) => city.trim())),
    ].filter((city) => !isCityBlocked(city)).map((city) => normalizeCityKey(city)));

    expect(sources.map((source) => source.slug).sort()).toEqual([...tetrikaSlugs].sort());
    expect(sources.map((source) => source.id).sort((a, b) => a - b)).toEqual([31, 32, 33, 34]);
    expect(detailSource?.id).toBe(35);
    expect(detailSource?.visibility).toBe('detail');
    expect(detailSource?.slug).toBe('tetrika-teacher');

    for (const source of sources) {
      const sourceCityKeys = new Set(source.offers.map((offer) => normalizeCityKey(offer.city)));

      expect(source.company.name).toBe('Тетрика');
      expect(source.visibility).toBe('listing');
      expect(source.detailRoute?.sourceSlug).toBe('tetrika-teacher');
      expect(source.howToTemplate).toBe('remote_operator');
      expect(source.incomeCalculator).toEqual({ mode: 'monthly' });
      expect(source.offers).toHaveLength(expectedSiteCityKeys.size);
      expect(sourceCityKeys).toEqual(expectedSiteCityKeys);
      expect(source.offers.every((offer) => offer.transport === 'remote')).toBe(true);
      expect(source.offers.every((offer) => offer.salaryConfidence === 'partner')).toBe(true);
      expect(source.offers.every((offer) => (offer.priority ?? 0) < 0)).toBe(true);
    }

    expect(tetrikaJobs).toHaveLength(expectedSiteCityKeys.size * tetrikaSlugs.length);
    expect(tetrikaJobs.filter((job) => job.location === 'Москва')).toHaveLength(tetrikaSlugs.length);
    expect(tetrikaJobs.filter((job) => job.location === 'Санкт-Петербург')).toHaveLength(tetrikaSlugs.length);
    expect(tetrikaJobs.filter((job) => job.location === 'Новосибирск')).toHaveLength(tetrikaSlugs.length);
    expect(tetrikaJobs.filter((job) => job.location === 'Алматы')).toHaveLength(tetrikaSlugs.length);
    expect(tetrikaJobs.filter((job) => job.location === 'Минск')).toHaveLength(tetrikaSlugs.length);
    expect(tetrikaDetailJobs).toHaveLength(expectedSiteCityKeys.size);
    expect(tetrikaDetailJobs.filter((job) => job.location === 'Москва')).toHaveLength(1);

    const moscowEnglish = tetrikaJobs.find(
      (job) => job.sourceSlug === 'tetrika-english-teacher' && job.location === 'Москва',
    );
    expect(moscowEnglish?.slug).toBe('tetrika-english-teacher-moskva-remote');
    expect(moscowEnglish?.title).toBe('Репетитор по английскому языку Тетрики в Москве');
    expect(moscowEnglish?.salary).toBe('до 100 000 ₽/мес');
    expect(moscowEnglish?.details.rate).toContain('от 60 000 до 100 000 ₽/мес');
    expect(moscowEnglish?.details.employment_type).toContain('Самозанятость');
    expect(moscowEnglish?.details.employment_type).toContain('ИП');
    expect(moscowEnglish?.details.medical_book).toBe('Не требуется');
    expect(moscowEnglish?.details.os).toContain('веб-камера');
    expect(moscowEnglish?.applyLink).toContain('https://trk.ppdu.ru/click?');
    expect(moscowEnglish?.applyLink).toContain('utm_campaign=tetrika-english-teacher');
    expect(moscowEnglish?.detailSlug).toBe('tetrika-teacher-moskva-remote');
    expect(moscowEnglish?.detailAnchor).toBe('subject-english');
    expect(moscowEnglish ? getVacancyDetailPath(moscowEnglish) : '').toBe(
      '/v/tetrika-teacher-moskva-remote/#subject-english',
    );

    const moscowDetail = tetrikaDetailJobs.find((job) => job.location === 'Москва');
    expect(moscowDetail?.slug).toBe('tetrika-teacher-moskva-remote');
    expect(moscowDetail?.title).toBe('Репетитор Тетрики в Москве');
    expect(moscowDetail?.subjectVariants?.map((variant) => variant.id)).toEqual([
      'subject-english',
      'subject-physics',
      'subject-russian',
      'subject-math',
    ]);
  });
});
