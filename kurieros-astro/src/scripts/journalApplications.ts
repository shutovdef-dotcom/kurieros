import type { Application } from '../pages/api/v1/journal-applications.json';
import { safeLocalStorage } from './safeStorage.js';
import { trackOptionalEvent } from './optionalMetrics';

const dialog = document.querySelector<HTMLDialogElement>('#article-application')!;
const title = dialog.querySelector<HTMLElement>('#job-service')!;
const note = dialog.querySelector<HTMLElement>('[data-job-note]')!;
const select = dialog.querySelector<HTMLSelectElement>('[data-job-city]')!;
const actions = dialog.querySelector<HTMLElement>('[data-job-actions]')!;
const kuper = dialog.querySelector<HTMLElement>('[data-kuper]')!;
const more = dialog.querySelector<HTMLAnchorElement>('[data-company-page]')!;
const cityKey = 'kurieros-selected-city';
let catalogue: Application[] | undefined;
let current: Application[] = [];
let revision = 0;

function showOptions() {
  actions.replaceChildren();
  for (const offer of current.filter(entry => entry.city === select.value)) {
    const button = document.createElement('a');
    button.href = '/v/' + offer.slug + '/';
    button.textContent = offer.role + ' →';
    button.setAttribute('data-apply-cta', '');
    button.dataset.applyPosition = 'journal';
    if (document.getElementById(offer.form + '-lead-modal')) button.dataset.leadFormType = offer.form;
    for (const [key, value] of Object.entries(offer.attrs)) {
      if (value) button.setAttribute(key, value);
    }
    actions.append(button);
  }
}

select.addEventListener('change', () => {
  if (select.value) {
    safeLocalStorage.set(cityKey, select.value);
    note.textContent = 'Выберите вариант, чтобы открыть анкету.';
    document.dispatchEvent(new Event('journal-city-selected'));
  }
  showOptions();
});
dialog.querySelector('[data-dismiss]')!.addEventListener('click', () => dialog.close());
dialog.addEventListener('close', () => { if (!dialog.open) revision++; });
actions.addEventListener('click', event => {
  if (event.target instanceof Element && event.target.closest('a')) dialog.close();
});

async function chooseJob(link: HTMLAnchorElement) {
  const request = ++revision;
  const brand = link.dataset.journalBrand;
  title.textContent = link.dataset.brandName || '';
  more.href = link.href;
  actions.replaceChildren();
  select.replaceChildren();
  select.parentElement!.hidden = true;
  kuper.hidden = brand !== 'kuper';
  note.textContent = kuper.hidden ? 'Загружаем города…' : 'Как хотите доставлять заказы? Откроется анкета Купера.';
  dialog.showModal();
  if (brand === 'kuper') return;
  try {
    if (!catalogue) {
      const result = await fetch('/api/v1/journal-applications.json', {cache: 'no-cache', signal: AbortSignal.timeout(9000)});
      if (!result.ok) throw new Error();
      const data: Application[] = await result.json();
      if (!Array.isArray(data)) throw new Error();
      catalogue = data;
    }
    if (request !== revision || !dialog.open) return;
    current = catalogue.filter(row => row.brand === brand);
    const cities = [...new Set(current.map(offer => offer.city))].sort((a,b) => a.localeCompare(b, 'ru'));
    if (!cities.length) throw new Error();
    const saved = safeLocalStorage.get(cityKey);
    select.replaceChildren(new Option('Выберите город', ''), ...cities.map(name => new Option(name, name)));
    if (saved && cities.includes(saved)) select.value = saved;
    note.textContent = saved && !select.value
      ? 'В выбранном городе сейчас нет подходящих предложений этой службы. Можно выбрать другой город.'
      : brand === 'vkusvill' ? 'Отклик по рекомендации курьера. Выберите город и транспорт. Адрес точки можно указать в анкете.'
        : 'Выберите город и вариант доставки для отклика.';
    select.parentElement!.hidden = false;
    showOptions();
  } catch {
    if (request === revision) note.textContent = 'Не удалось получить список. Перейдите к вакансиям компании.';
  }
}

document.addEventListener('click', event => {
  const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[data-journal-brand]') : null;
  if (!link || event.defaultPrevented) return;
  trackOptionalEvent('journal_company_click', {
    article_path: location.pathname, company: link.dataset.brandName, recommendation_type: link.dataset.brandMode,
    partner_domain: link.hostname,
  });
  if (link.dataset.brandMode !== 'form' || event.button || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
  if (typeof dialog.showModal !== 'function') return;
  event.preventDefault();
  void chooseJob(link);
});
