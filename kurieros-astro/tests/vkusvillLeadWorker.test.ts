import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import worker, { createWorker } from '../workers/vkusvill-lead/src/index';

const origin = 'https://kurerok.ru';
const env = {
  ALLOWED_ORIGINS: origin,
  VKUSVILL_REFERRER_NAME: 'Тестовый Приглашающий',
  VKUSVILL_REFERRER_INN: '000000000184',
  TELEGRAM_BOT_TOKEN: 'test',
  TELEGRAM_CHAT_ID: 'test-chat',
};
const lead = {
  name: 'Тестовый Кандидат', citizenship: 'РФ', inn: '000000000258', phone: '+7 (000) 000-00-00',
  city: 'Тестоград', pointId: 'А-001', transport: 'auto', consent: true,
};
const request = (data: unknown, from = origin) => new Request('https://worker.example/lead', {
  method: 'POST', headers: { Origin: from, 'Content-Type': 'application/json' },
  body: JSON.stringify(data),
});
const status = () => new Request('https://worker.example/status');
const submit = vi.fn(async () => 'accepted' as const);
const mock = createWorker({
  isHiring: point => point.city === lead.city && point.pointId === lead.pointId && point.transport === 'auto',
  submit,
});
const outbound = vi.fn(async (_url: string, _opts: RequestInit) => Response.json({ ok: true }));
const ctx = { waitUntil: vi.fn() };
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('fetch', outbound);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('ВкусВилл · закрытый приём', () => {
  it('даже со всеми переменными не читает заявку и не вызывает сеть', async () => {
    const req = request(lead);
    expect(await (await worker.fetch(status(), env, ctx)).json()).toEqual({ accepting: false, points: [] });
    const res = await worker.fetch(req, env, ctx);
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ ok: false, error: 'intake_unavailable' });
    expect(req.bodyUsed).toBe(false);
    expect(outbound).not.toHaveBeenCalled();
    expect(ctx.waitUntil).not.toHaveBeenCalled();
  });
  it('не открывает приём без настройки приглашающего', async () => {
    const bad = { ...env, VKUSVILL_REFERRER_INN: '' };
    expect(await (await mock.fetch(status(), bad, ctx)).json()).toEqual({ accepting: false, points: [] });
    expect((await mock.fetch(request(lead), bad, ctx)).status).toBe(503);
    expect(submit).not.toHaveBeenCalled();
  });
  it('разрешает preflight с сайта, отклоняет посторонние источники', async () => {
    const pre = new Request('https://worker.example/lead', { method: 'OPTIONS', headers: { Origin: origin } });
    const res = await worker.fetch(pre, env, ctx);
    expect(res.status).toBe(204);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe(origin);
    expect((await mock.fetch(request(lead, 'https://other.example'), env, ctx)).status).toBe(403);
    expect(submit).not.toHaveBeenCalled();
  });
});

describe('ВкусВилл · только имитация приёма', () => {
  it.each([
    { consent: false }, { consent: 'true' }, { name: 'А' }, { phone: 'не телефон' },
    { citizenship: '' }, { inn: '123' }, { inn: env.VKUSVILL_REFERRER_INN },
    { pointId: '' }, { city: 'Другой' }, { pointId: 'Б-002' }, { transport: 'bicycle' },
    { transport: 'foot' }, { referrer: 'override' },
  ])('отклоняет некорректные поля %o', async change => {
    const res = await mock.fetch(request({ ...lead, ...change }), env, ctx);
    expect(res.status).toBe(400);
    expect(submit).not.toHaveBeenCalled();
    expect(outbound).not.toHaveBeenCalled();
  });
  it('подставляет приглашающего только на сервере и передаёт в Telegram только статус', async () => {
    const res = await mock.fetch(request(lead), env, ctx);
    expect(await res.json()).toEqual({ ok: true });
    expect(submit).toHaveBeenCalledWith({ ...lead, phone: '80000000000' }, {
      fullName: env.VKUSVILL_REFERRER_NAME, inn: env.VKUSVILL_REFERRER_INN, role: 'Курьер',
    });
    expect(outbound).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(outbound.mock.calls[0][1].body))).toEqual({
      chat_id: 'test-chat', text: 'ВкусВилл · Приём заявки подтверждён.',
    });
  });
  it('не повторяет отправку и не сообщает об успехе при потере подтверждения', async () => {
    submit.mockRejectedValueOnce(new Error(lead.name));
    const res = await mock.fetch(request(lead), env, ctx);
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ ok: false, error: 'acceptance_unknown' });
    expect(submit).toHaveBeenCalledTimes(1);
    expect(String(outbound.mock.calls[0][1].body)).not.toContain(lead.name);
  });
  it('сохраняет отказ при сбое уведомления', async () => {
    const failure = createWorker({ isHiring: () => true, submit: async () => 'rejected' });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    outbound.mockRejectedValueOnce(new Error(lead.phone));
    const res = await failure.fetch(request(lead), env, ctx);
    await ctx.waitUntil.mock.calls[0][0];
    expect(res.status).toBe(422);
    expect(warn).toHaveBeenCalledWith('[vkusvill] notification unavailable');
  });
});
