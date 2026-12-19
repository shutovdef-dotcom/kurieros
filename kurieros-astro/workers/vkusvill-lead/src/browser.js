export const formUrl = 'https://forms.yandex.ru/cloud/67c05818eb61466824a59758/';

const fields = [
  ['answer_short_text_72212908', 'Укажи свои полные Фамилию, Имя и Отчество'],
  ['answer_short_text_72213045', 'Укажи свою роль в компании'],
  ['answer_short_text_72213097', 'Укажи свой ИНН'],
  ['answer_short_text_72213146', 'Укажи Фамилию и Имя друга'],
  ['id-question-72545039', 'Укажи гражданство друга'],
  ['id-question-136411731', 'Укажи ИНН друга'],
  ['answer_short_text_72213279', 'Укажи телефон друга, чтобы мы могли ему позвонить'],
  ['answer_short_text_72213294', 'Укажи номер склада или адрес, на который приглашаешь друга'],
];
const citySelector = 'form input[role="combobox"]';

// Executed in the page. A changed form must never silently swap the candidate and referrer.
export function checkForm(url, schema, values, place, submit) {
  if (location.origin + location.pathname !== url || document.forms.length !== 1) return false;
  const form = document.forms[0];
  const buttons = form.querySelectorAll('button[type="submit"]');
  const city = form.querySelector('input[role="combobox"]');
  if (form.querySelectorAll('input, textarea, select').length !== 9 || !city ||
      document.getElementById(city.id + '-label')?.querySelector('p')?.innerText.trim() !==
        'Укажи город, в котором друг планирует работать' ||
      buttons.length !== 1 || buttons[0].innerText.trim() !== 'Отправить') return false;
  if (place && (city.value !== place || city.getAttribute('aria-expanded') !== 'false' ||
      city.getAttribute('aria-invalid') === 'true' || city.getAttribute('aria-busy') === 'true' ||
      form.innerText.includes('Не удалось загрузить данные'))) return false;
  for (const [i, [name, title]] of schema.entries()) {
    const input = form.elements.namedItem(name);
    if (!input || input.type !== 'text' || input.disabled || !input.getClientRects().length ||
        !document.getElementById(input.getAttribute('aria-labelledby'))?.querySelector('p')?.innerText.trim().startsWith(title) ||
        input.value !== (values?.[i] ?? '')) return false;
  }
  if (submit) {
    if (!place || !values || buttons[0].disabled || form.querySelector('[aria-invalid="true"], :invalid') ||
        !buttons[0].getClientRects().length) return false;
    buttons[0].click();
  }
  return true;
}

export function exactCity(city, region) {
  const options = Array.from(document.querySelectorAll('[role="option"]')).filter(el =>
    el.getClientRects().length > 0 &&
    el.innerText.split(',')[0].trim().toLowerCase().replace(/ё/g, 'е') === city.toLowerCase().replace(/ё/g, 'е'));
  const matches = region ? options.filter(el =>
    el.innerText.toLowerCase().replace(/ё/g, 'е').split(',').slice(1).join(',').includes(region.toLowerCase().replace(/ё/g, 'е'))) : options;
  if (matches.length > 1) throw new Error('ambiguous_city');
  return matches[0] || false;
}

export function resultState(url) {
  if (location.origin + location.pathname !== url) return false;
  if (document.querySelector('form [aria-invalid="true"]')) return 'rejected';
  if (document.querySelector('form button[type="submit"]')) return false;
  return document.body.innerText.split('\n').some(line =>
    /^(?:спасибо[!,]?\s*)?(?:ваш(?:и)? )?(?:ответы? (?:записаны|отправлены|приняты|сохранены|записан|отправлен|принят|сохранён)|форма отправлена|заявка (?:отправлена|принята))\s*[.!]?$/iu.test(line.trim()))
    ? 'accepted' : false;
}

export async function fillForm(page, lead, referrer, address) {
  if (lead.consent !== true || !address || referrer.role !== 'Курьер') throw new Error('invalid_input');
  await page.waitForSelector(citySelector, { visible: true });
  if (!await page.evaluate(checkForm, formUrl, fields, null, null, false)) throw new Error('form_changed');
  await page.type(citySelector, lead.city);
  const option = await page.waitForFunction(exactCity, { timeout: 8000 }, lead.city, lead.region);
  const place = await option.evaluate(el => el.innerText.trim());
  await option.asElement().click();
  await option.dispose();
  // Yandex refreshes suggestions after a selection. The city text can stay
  // visible even when that second request fails. Verify before entering PII.
  await page.waitForNetworkIdle({ idleTime: 750, timeout: 5000 });
  await page.waitForFunction(checkForm, { timeout: 3000 }, formUrl, fields, null, place, false);
  const values = [referrer.fullName, referrer.role, referrer.inn, lead.name, lead.citizenship, lead.inn, lead.phone, address];
  for (const [i, [name]] of fields.entries()) {
    const selector = 'form input[name="' + name + '"]';
    await page.focus(selector);
    await page.keyboard.sendCharacter(values[i]);
    await page.keyboard.press('Tab');
  }
  if (!await page.evaluate(checkForm, formUrl, fields, values, place, false)) throw new Error('invalid_fields');
  return { values, place };
}

export async function sendForm(page, lead, referrer, address) {
  const { values, place } = await fillForm(page, lead, referrer, address);
  if (!await page.evaluate(checkForm, formUrl, fields, values, place, true)) throw new Error('not_submitted');
  const result = await page.waitForFunction(resultState, { timeout: 15000 }, formUrl);
  return result.jsonValue();
}

export async function browserSubmit(binding, lead, referrer, address) {
  const { default: puppeteer } = await import('@cloudflare/puppeteer');
  const browser = await puppeteer.launch(binding);
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(12000);
    const response = await page.goto(formUrl, { waitUntil: 'domcontentloaded', timeout: 20000 });
    if (!response?.ok()) throw new Error('unavailable');
    return await sendForm(page, lead, referrer, address);
  } finally {
    await browser.close().catch(() => {});
  }
}
