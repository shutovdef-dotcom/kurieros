/**
 * Partner / affiliate URL constants.
 *
 * Centralised so partner links (referral apply URLs and externally
 * hosted logos) are rotatable from one place. Every partner-link
 * consumer in the codebase should pull from this module.
 *
 * Conventions:
 *   • `*_APPLY` — referral landing URL the user is sent to when
 *     clicking «Откликнуться» / «Заполнить заявку». Always carries the
 *     partner-supplied tracking params (`erid`, `utm_*`).
 *   • `*_LOGO` — bundled image under /public/logos/. Do not hot-link
 *     partner CDN logo URLs from generated pages; browser QA treats
 *     those as brittle external resources.
 *   • `*_REF_LANDING_*` — landing URLs for the Ozon recruitment forms;
 *     consumed by ozonOffers.ts when building the Ozon Lead modal.
 *
 * Adding a new partner: add the apply/logo constants below, import
 * them where the company-source object is built.
 */

// === Yandex Eda =====================================================
export const YANDEX_EDA_APPLY = 'https://my.saleads.pro/s/vtg97?erid=2Vtzqv6uPKi';

// Pampadu, publisher kurerok.ru (siteId 22074). Offer 2304 uses a shared
// application for Lavka and Eda. Keep the existing Eda placement separate.
export const YANDEX_LAVKA_APPLY =
  'https://trk.ppdu.ru/click?uid=119136&oid=2304&erid=CQH36pWzJqVGXC5oLesaXVE6ms2GBW5Dq6LVg8mVR8avYf&siteId=22074';
// Offer 1891 requires registration from a phone, in Moscow or St Petersburg.
export const DOSTAVISTA_APPLY =
  'https://trk.ppdu.ru/click?uid=119136&oid=1891&erid=2SDnjcr4Hwc&siteId=22074';

// === Яндекс Доставка — грузовой автомобиль ==========================
export const YANDEX_DELIVERY_CARGO_LOGO = '/logos/yandex-delivery-cargo.png';
export const YANDEX_DELIVERY_CARGO_APPLY =
  'https://trk.ppdu.ru/click/k3BRrv5U?erid=CQH36pWzJqVGXC5oTTDpMBk8ei82kpZxV9ZJ1ZC292TAKx';

// === Yandex Go international ========================================
export const YANDEX_GO_BY_LOGO = '/logos/yandex-go-belarus.jpg';
export const YANDEX_GO_BY_APPLY = 'https://my.saleads.pro/s/87zbi';
export const YANDEX_GO_KZ_LOGO = '/logos/yandex-go-kazakhstan.jpg';
export const YANDEX_GO_KZ_APPLY = 'https://my.saleads.pro/s/catm5';
export const YANDEX_GO_KG_LOGO = '/logos/yandex-go-kyrgyzstan.jpg';
export const YANDEX_GO_KG_APPLY = 'https://my.saleads.pro/s/6vx98';
export const YANDEX_GO_UZ_LOGO = '/logos/yandex-go-uzbekistan.jpg';
export const YANDEX_GO_UZ_APPLY = 'https://my.saleads.pro/s/5weJq';

// === Купер (ex. СберМаркет) =========================================
export const KUPER_LOGO = '/logos/kuper.png';
// Pampadu 3046, approved placement kurerok.ru. Each role has a separate form.
const kuperLanding = (id: number) =>
  `https://trk.ppdu.ru/click?uid=119136&oid=3046&erid=2SDnjeL6Zwp&landingId=${id}&siteId=22074`;
export const KUPER_FOOT_APPLY = kuperLanding(3267);
export const KUPER_PACKER_APPLY = kuperLanding(3268);
export const KUPER_AUTO_APPLY = kuperLanding(3269);
export const KUPER_BIKE_APPLY = kuperLanding(3270);

// === Т-Банк =========================================================
export const T_BANK_LOGO = '/logos/t-bank.png';
export const T_BANK_APPLY = 'https://trk.ppdu.ru/click/X76Tf6si?erid=2SDnjcbs16H';

// === Efin ===========================================================
export const EFIN_LOGO = '/logos/efin.png';
export const EFIN_APPLY = 'https://trk.ppdu.ru/click/VuqTAiCx?erid=2SDnjdmxiVK';

// === Самокат ========================================================
// Самокат courier-partner — CPA via leads.su (same network as Альфа-Банк).
// Local SVG placeholder in /public/logos/ until a real brand SVG is supplied.
export const SAMOKAT_LOGO = '/logos/samokat.svg';
export const SAMOKAT_APPLY =
  'https://pxl.leads.su/click/dda95ad94f19aab8dca8a2a2647a6742';

// === X5 Доставка ====================================================
// X5 Delivery driver offer — CPA via Lovko/Affise.
export const X5_DELIVERY_LOGO = '/logos/x5-delivery.png';
export const X5_DELIVERY_APPLY = 'https://tracking.lovko.pro/click?pid=5005&offer_id=40';

// === Voxys ==========================================================
export const VOXYS_LOGO = '/logos/voxys.png';
export const VOXYS_APPLY = 'https://my.saleads.pro/s/pu813/3127?erid=2VtzqwpNari';

// === МТС Банк =======================================================
// MTS Bank remote call-center operator — CPA via pampadu (oid=1534).
export const MTS_BANK_LOGO = '/logos/mts-bank.png';
export const MTS_BANK_APPLY =
  'https://trk.ppdu.ru/click?uid=119136&oid=1534&erid=2SDnjdhc8em';

// === Qlean ===========================================================
// Qlean cleaner / service-worker offer — CPA via leads.su.
export const QLEAN_LOGO = '/logos/qlean.svg';
export const QLEAN_APPLY =
  'https://pxl.leads.su/click/adf39bd0196f02a416ba6dd3ff62aa71?erid=LjN8KA4D1';

// === Сервис «Руки» ==================================================
// Repair/service-worker offers — CPA via Saleads.
export const RUKI_LOGO = '/logos/ruki.png';
export const RUKI_APPLY = 'https://my.saleads.pro/s/1fbdx?erid=2Vtzqv6rp1j';

// === Домовёнок ======================================================
// Window-cleaner service-worker offer — CPA via Saleads.
export const DOMOVENOK_LOGO = '/logos/domovenok.png';
export const DOMOVENOK_APPLY = 'https://my.saleads.pro/s/u8jcm/5859?erid=2VtzqvsLSU5';

// === Тетрика ========================================================
// Online tutor offers — CPA via pampadu (oid=1044).
export const TETRIKA_LOGO = '/logos/tetrika.png';
export const TETRIKA_APPLY =
  'https://trk.ppdu.ru/click?uid=119136&oid=1044&erid=2SDnjeLCgoN';

// === Альфа-Банк =====================================================
export const ALFA_BANK_LOGO = '/logos/alfa-bank.svg';
export const ALFA_BANK_APPLY =
  'https://pxl.leads.su/click/00012fe3aecb294c077b1c68b4594cb0?erid=2W5zFJdQNW4';

// === Бургер Кинг ====================================================
// Burger King повар-кассир (cook-cashier) — CPA via pampadu (oid=2085).
export const BURGER_KING_LOGO = '/logos/burger-king.png';
export const BURGER_KING_APPLY =
  'https://trk.ppdu.ru/click?uid=119136&oid=2085&erid=2SDnjdu6ZqS';

// === Ozon ===========================================================
// Ozon Fresh shares the parent SVG (PR #98).
export const OZON_LOGO = '/logos/ozon.svg';
export const OZON_FRESH_LOGO = '/logos/ozon.svg';
export const OZON_REF_LANDING_SKLAD =
  'https://recruitment.ozon.ru/ref-courier-sklad';
export const OZON_REF_LANDING_FRESH =
  'https://recruitment.ozon.ru/fresh-referral-office';
// Magic prefix recognised by JobCard.astro / pages/v/[slug].astro to
// open OzonLeadModal.astro instead of navigating externally.
export const OZON_LEAD_APPLY = 'lead-form:ozon';
