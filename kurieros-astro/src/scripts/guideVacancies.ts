import type { GuideCatalogue, GuideOffer } from '../utils/guideVacancies';
import { trackOptionalEvent } from './optionalMetrics';
import { safeLocalStorage } from './safeStorage.js';

const cityKey = 'kurieros-selected-city';
const normalize = (text: string) => text.trim().toLowerCase().replace(/ё/g, 'е').replace(/[-\s]+/g, ' ');

async function setup(root: HTMLElement) {
  const form = root.querySelector('form')!;
  const input = form.querySelector('input')!;
  const suggestions = root.querySelector<HTMLElement>('[data-suggestions]')!;
  const status = root.querySelector<HTMLElement>('[data-status]')!;
  const referral = root.querySelector<HTMLElement>('[data-referral]')!;
  const cards = root.querySelector<HTMLElement>('[data-cards]')!;
  const template = root.querySelector('template')!;
  let catalogue: GuideCatalogue;
  try {
    const response = await fetch('/api/v1/guide-offers.json', { cache: 'no-cache' });
    if (!response.ok) throw new Error();
    catalogue = await response.json();
    if (!Object.keys(catalogue).length) throw new Error();
  } catch {
    status.textContent = 'Не удалось загрузить подборку. Откройте каталог городов.';
    return;
  }
  const cities = Object.keys(catalogue);
  const seen = new Set<string>();
  const observers: IntersectionObserver[] = [];

  function clearOffers() {
    for (const observer of observers) observer.disconnect();
    observers.length = 0;
    cards.replaceChildren();
    status.textContent = '';
    referral.hidden = true;
  }

  function addCard(offer: GuideOffer, city: string, index: number) {
    const card = template.content.querySelector('a')!.cloneNode(true) as HTMLAnchorElement;
    card.href = offer.href;
    card.querySelector('img')!.src = offer.companyLogo;
    card.querySelector('strong')!.textContent = offer.company;
    card.querySelector('[data-role]')!.textContent = offer.role;
    cards.append(card);

    const payload = {
      article_path: location.pathname,
      destination_path: offer.href,
      recommendation_type: offer.referral ? 'vkusvill' : 'local_alternative',
      card_position: index + 1,
      vacancy_slug: card.pathname.split('/')[2],
      source_slug: offer.sourceSlug,
      transport: offer.transport,
      company: offer.company,
      city,
    };
    const view = () => {
      if (seen.has(offer.href)) return;
      seen.add(offer.href);
      trackOptionalEvent('guide_offer_view', payload);
    };
    if ('IntersectionObserver' in window && !seen.has(offer.href)) {
      const observer = new IntersectionObserver(([entry]) => {
        if (card.isConnected && entry.isIntersecting && entry.intersectionRatio >= 0.5) {
          observer.disconnect();
          view();
        }
      }, { threshold: 0.5 });
      observer.observe(card);
      observers.push(observer);
    }
    card.addEventListener('click', () => {
      view();
      trackOptionalEvent('guide_offer_click', payload);
    });
  }

  function show(city: string) {
    clearOffers();
    suggestions.replaceChildren();
    input.value = city;
    const offers = catalogue[city];
    if (!offers.length) {
      status.textContent = 'В этом городе пока нет курьерских вакансий в каталоге. Выберите другой город.';
      return;
    }
    referral.hidden = !offers[0].referral;
    status.textContent = city + ' · Выберите вакансию, чтобы посмотреть условия.';
    offers.forEach((offer, i) => addCard(offer, city, i));
  }

  function choose(city: string) {
    safeLocalStorage.set(cityKey, city);
    show(city);
  }

  function suggest() {
    clearOffers();
    suggestions.replaceChildren();
    const query = normalize(input.value);
    const matches = cities.filter(city => normalize(city).includes(query));
    if (query) matches.sort((a, b) => normalize(a).indexOf(query) - normalize(b).indexOf(query));
    if (!matches.length) status.textContent = 'Город не найден. Проверьте название или укажите другой город.';
    for (const city of matches.slice(0, query ? 6 : 3)) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = city;
      button.addEventListener('click', () => choose(city));
      suggestions.append(button);
    }
  }

  input.addEventListener('input', suggest);
  form.addEventListener('submit', event => {
    event.preventDefault();
    const query = normalize(input.value);
    const city = cities.find(name => normalize(name) === query);
    if (city) choose(city);
    else {
      suggest();
      if (suggestions.childElementCount) status.textContent = 'Выберите город из подсказок.';
    }
  });
  form.hidden = false;
  document.addEventListener('journal-city-selected', () => {
    const chosen = safeLocalStorage.get(cityKey);
    if (chosen && cities.includes(chosen)) show(chosen);
  });
  const saved = safeLocalStorage.get(cityKey);
  if (saved && cities.includes(saved)) show(saved);
  else suggest();
}

const block = document.querySelector<HTMLElement>('[data-guide-offers]');
if (block) {
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        observer.disconnect();
        void setup(block);
      }
    }, { rootMargin: '700px' });
    observer.observe(block);
  } else void setup(block);
}
