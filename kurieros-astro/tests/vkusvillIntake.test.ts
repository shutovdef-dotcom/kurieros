import { afterEach, describe, expect, it, vi } from 'vitest';
import worker, { CandidateGate } from '../workers/vkusvill-lead/src/index';
import * as form from '../workers/vkusvill-lead/src/browser.js';
import catalogue from '../src/data/vkusvill-points.json';

const point = catalogue.find(p => p.sourceCity !== p.city)!;
const origin = 'https://kurerok.ru';
const lead = {
  city: point.city, pointId: point.id, transport: 'auto', consent: true,
  name: 'Тест Анкета', inn: '000000000258', phone: '+70000000000', citizenship: 'Россия',
};
const request = (change = {}) => new Request('https://worker.example/lead', {
  method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' },
  body: JSON.stringify({ ...lead, ...change }),
});
const status = (transport = 'auto') => new Request('https://worker.example/status?city=' + encodeURIComponent(point.city) + '&transport=' + transport);

function simulation() {
  const waitUntil = vi.fn();
  const idFromName = vi.fn((name: string) => name);
  const claim = vi.fn(async () => new Response(null, { status: 201 }));
  const limit = vi.fn(async () => ({ success: true }));
  const submit = vi.spyOn(form, 'browserSubmit').mockResolvedValue('accepted');
  const notify = vi.fn(async () => Response.json({ ok: true }));
  vi.stubGlobal('fetch', notify);
  const env = {
    VKUSVILL_ENABLED: 'true', VKUSVILL_REFERRER_NAME: 'Тестовый Приглашающий Отчество',
    VKUSVILL_REFERRER_INN: '000000000184', ALLOWED_ORIGINS: origin, BROWSER: {},
    DEDUP_SECRET: 'test'.repeat(10), TELEGRAM_BOT_TOKEN: 'test', TELEGRAM_CHAT_ID: 'test',
    CANDIDATES: { idFromName, get: () => ({ fetch: claim }) }, RATE_LIMITER: { limit },
  };
  return { env, claim, idFromName, limit, submit, notify, ctx: { waitUntil } };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('ВкусВилл · Browser Run и защита от повторов', () => {
  it.each(['auto', 'bicycle'])('возвращает только точки выбранного города для %s', async transport => {
    const { env, ctx } = simulation();
    const res = await worker.fetch(status(transport), env, ctx);
    expect(await res.json()).toEqual({ accepting: true, points: catalogue.filter(p => p.city === point.city)
      .map(({ id, address }) => ({ id, address })) });
    expect(await (await worker.fetch(status('other'), env, ctx)).json()).toEqual({ accepting: false, points: [] });
  });
  it.each(['VKUSVILL_ENABLED', 'TELEGRAM_CHAT_ID', 'BROWSER', 'CANDIDATES', 'RATE_LIMITER', 'DEDUP_SECRET'])('закрыт без %s', async key => {
    const { env, ctx } = simulation();
    const res = await worker.fetch(status(), { ...env, [key]: undefined }, ctx);
    expect(await res.json()).toEqual({ accepting: false, points: [] });
  });
  it('передаёт точку из каталога, один раз даже при смене транспорта', async () => {
    const { env, ctx, submit, claim, notify, idFromName } = simulation();
    const res = await worker.fetch(request(), env, ctx);
    expect(res.status).toBe(200);
    expect(submit).toHaveBeenCalledWith(env.BROWSER, expect.objectContaining({
      city: point.sourceCity, region: point.region, phone: '80000000000',
    }), { fullName: env.VKUSVILL_REFERRER_NAME, role: 'Курьер', inn: env.VKUSVILL_REFERRER_INN }, point.address);
    claim.mockResolvedValueOnce(new Response(null, { status: 409 }));
    expect((await worker.fetch(request({ transport: 'bicycle' }), env, ctx)).status).toBe(409);
    expect(idFromName.mock.calls[0][0]).toMatch(/^[a-f0-9]{64}$/);
    expect(idFromName.mock.calls[0][0]).toEqual(idFromName.mock.calls[1][0]);
    expect(submit).toHaveBeenCalledTimes(1);
    expect(notify).toHaveBeenCalledTimes(1);
  });
  it('отклоняет чужую точку, ошибку ИНН и слишком большой ввод до открытия браузера', async () => {
    const { env, ctx, submit, claim } = simulation();
    expect((await worker.fetch(request({ city: 'Other' }), env, ctx)).status).toBe(400);
    expect((await worker.fetch(request({ inn: '000000000259' }), env, ctx)).status).toBe(400);
    expect((await worker.fetch(request({ name: 'я'.repeat(4000) }), env, ctx)).status).toBe(413);
    expect(claim).not.toHaveBeenCalled();
    expect(submit).not.toHaveBeenCalled();
  });
  it('при превышении лимита или сбое защиты не отправляет', async () => {
    const { env, ctx, submit, limit, claim } = simulation();
    limit.mockResolvedValueOnce({ success: false });
    expect((await worker.fetch(request(), env, ctx)).status).toBe(429);
    claim.mockRejectedValueOnce(new Error());
    expect((await worker.fetch(request(), env, ctx)).status).toBe(503);
    expect(submit).not.toHaveBeenCalled();
  });
  it('ограничивает повтор на 24 часа и удаляет отметку по таймеру', async () => {
    const time = vi.spyOn(Date, 'now').mockReturnValue(100);
    let value: number | undefined;
    const setAlarm = vi.fn();
    const storage = {
      get: async () => value, put: async (_key: string, n: number) => { value = n; },
      deleteAll: async () => { value = undefined; }, setAlarm,
    };
    const gate = new CandidateGate({ storage, blockConcurrencyWhile: fn => fn() });
    expect((await gate.fetch()).status).toBe(201);
    expect((await gate.fetch()).status).toBe(409);
    expect(setAlarm).toHaveBeenCalledWith(86400100);
    time.mockReturnValue(86400101);
    await gate.alarm();
    expect(value).toBeUndefined();
    expect((await gate.fetch()).status).toBe(201);
  });
  it('не сообщает успех после неопределённого результата, скрывает исключения Telegram', async () => {
    const { env, ctx, notify, submit } = simulation();
    submit.mockRejectedValueOnce(new Error(lead.name));
    notify.mockResolvedValueOnce(Response.json({ ok: false }));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const response = await worker.fetch(request(), env, ctx);
    expect(response.status).toBe(502);
    await ctx.waitUntil.mock.calls[0][0];
    expect(warn).toHaveBeenCalledWith('[vkusvill] notification unavailable');
    expect(JSON.stringify(notify.mock.calls)).not.toContain(lead.name);
    expect(JSON.stringify(notify.mock.calls)).toContain('Нет подтверждения');
  });
});

describe('ВкусВилл · публичная форма', () => {
  function pageMock() {
    const click = vi.fn();
    const evaluate = vi.fn(async () => true);
    const option = { evaluate: async () => 'Москва, Москва и Московская область', asElement: () => ({ click }), dispose: vi.fn() };
    return {
      evaluate, focus: vi.fn(), type: vi.fn(), waitForSelector: vi.fn(), waitForNetworkIdle: vi.fn(),
      waitForFunction: vi.fn().mockResolvedValueOnce(option).mockResolvedValueOnce(true)
        .mockResolvedValueOnce({ jsonValue: async () => 'accepted' }),
      keyboard: { sendCharacter: vi.fn(), press: vi.fn() },
    };
  }
  const ref = { role: 'Курьер', fullName: 'Фамилия Имя Отчество', inn: '000000000184' };
  const entry = { ...lead, city: 'Москва', region: 'Москва', phone: '80000000000' };

  it('проверяет все значения и нажимает один раз после выбора города', async () => {
    const page = pageMock();
    expect(await form.sendForm(page, entry, ref, 'Адрес')).toBe('accepted');
    expect(page.keyboard.sendCharacter.mock.calls.map(args => args[0])).toEqual([
      ref.fullName, ref.role, ref.inn, entry.name, entry.citizenship, entry.inn, entry.phone, 'Адрес',
    ]);
    expect(page.evaluate.mock.calls.filter(call => Array.from<unknown>(call).at(-1) === true)).toHaveLength(1);
    expect(page.waitForFunction).toHaveBeenCalledWith(form.exactCity, expect.anything(), entry.city, entry.region);
  });
  it('останавливается до ввода при изменении анкеты', async () => {
    const page = pageMock();
    page.evaluate.mockResolvedValueOnce(false);
    await expect(form.sendForm(page, entry, ref, 'Адрес')).rejects.toThrow('form_changed');
    expect(page.keyboard.sendCharacter).not.toHaveBeenCalled();
  });
  it('не вводит личные данные, пока Яндекс уточняет город', async () => {
    const page = pageMock();
    page.waitForNetworkIdle.mockRejectedValueOnce(new Error('city_timeout'));
    await expect(form.sendForm(page, entry, ref, 'Адрес')).rejects.toThrow('city_timeout');
    expect(page.keyboard.sendCharacter).not.toHaveBeenCalled();
    expect(page.evaluate).toHaveBeenCalledTimes(1);
  });
  it('не нажимает при несовпадении повторно считанных полей', async () => {
    const page = pageMock();
    page.evaluate.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    await expect(form.sendForm(page, entry, ref, 'Адрес')).rejects.toThrow('invalid_fields');
    expect(page.evaluate).toHaveBeenCalledTimes(2);
  });
});
