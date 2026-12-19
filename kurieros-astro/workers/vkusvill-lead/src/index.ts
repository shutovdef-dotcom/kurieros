import points from '../../../src/data/vkusvill-points.json';
import { browserSubmit } from './browser.js';
import { claim, type GateNamespace } from './gate';
export { CandidateGate } from './gate';

type Transport = 'auto' | 'bicycle';
type Point = { city: string; pointId: string; transport: Transport };
type Lead = Point & { name: string; citizenship: string; inn: string; phone: string; consent: true };
type Referrer = { fullName: string; inn: string; role: 'Курьер' };
type Env = {
  ALLOWED_ORIGINS?: string;
  VKUSVILL_ENABLED?: string;
  DEDUP_SECRET?: string;
  CANDIDATES?: GateNamespace;
  BROWSER?: unknown;
  RATE_LIMITER?: { limit: (options: { key: string }) => Promise<{ success: boolean }> };
  VKUSVILL_REFERRER_NAME?: string;
  VKUSVILL_REFERRER_INN?: string;
  TELEGRAM_BOT_TOKEN?: string;
  TELEGRAM_CHAT_ID?: string;
};

// Server-side only. No external URL, destination or referrer can be provided by a client.
type Channel = {
  isHiring: (point: Point) => boolean;
  submit: (lead: Lead, referrer: Referrer) => Promise<'accepted' | 'rejected'>;
};

function validInn(value: string) {
  if (!/^[0-9]{12}$/.test(value) || /^0+$/.test(value)) return false;
  const check = (weights: number[]) =>
    weights.reduce((sum, weight, i) => sum + weight * Number(value[i]), 0) % 11 % 10 === Number(value[weights.length]);
  return check([7, 2, 4, 10, 3, 5, 9, 4, 6, 8]) && check([3, 7, 2, 4, 10, 3, 5, 9, 4, 6, 8]);
}

function productionChannel(env: Env): Channel | undefined {
  if (env.VKUSVILL_ENABLED !== 'true' || !env.BROWSER || !env.RATE_LIMITER || !env.CANDIDATES ||
      !env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID || (env.DEDUP_SECRET?.length ?? 0) < 32) return;
  return {
    isHiring: point => points.some(p => p.city === point.city && p.id === point.pointId),
    submit: async (lead, referrer) => {
      const point = points.find(p => p.city === lead.city && p.id === lead.pointId);
      if (!point) return 'rejected';
      return browserSubmit(env.BROWSER, { ...lead, city: point.sourceCity, region: point.region }, referrer, point.address);
    },
  };
}

async function smallJson(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) throw new Error('invalid_json');
  const bytes = new Uint8Array(4096);
  let length = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (length + value.length > bytes.length) {
      void reader.cancel().catch(() => {});
      throw new RangeError();
    }
    bytes.set(value, length);
    length += value.length;
  }
  return JSON.parse(new TextDecoder().decode(bytes.subarray(0, length)));
}
const validName = (value: string) =>
  value.length <= 160 && /^\p{L}[\p{L}’'\-]*(?: +\p{L}[\p{L}’'\-]*)+$/u.test(value);

function referrerFrom(env: Env): Referrer | null {
  const fullName = env.VKUSVILL_REFERRER_NAME?.trim() || '';
  const inn = env.VKUSVILL_REFERRER_INN?.trim() || '';
  return validName(fullName) && validInn(inn) ? { fullName, inn, role: 'Курьер' } : null;
}

function parseLead(body: unknown, referrer: Referrer, channel: Channel): Lead | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const data = body as Record<string, unknown>;
  if (data.consent !== true || Object.keys(data).length !== 8) return null;
  const field = (key: string) => typeof data[key] === 'string' ? data[key].trim() : '';
  const name = field('name');
  const citizenship = field('citizenship');
  const inn = field('inn');
  const rawPhone = field('phone');
  const city = field('city');
  const pointId = field('pointId');
  const transport = field('transport');
  if (!validName(name) || !validInn(inn) || inn === referrer.inn) return null;
  if (!/^[\p{L}][\p{L} .’'()-]{0,99}$/u.test(citizenship)) return null;
  if (!/^[+0-9 ()-]{10,25}$/.test(rawPhone)) return null;
  const digits = rawPhone.replace(/[ ()-]/g, '');
  if (!/^(?:\+7|7|8)?[0-9]{10}$/.test(digits)) return null;
  const phone = '8' + digits.slice(-10);
  if (!city || !pointId || (transport !== 'auto' && transport !== 'bicycle')) return null;
  if (!channel.isHiring({ city, pointId, transport })) return null;
  return { name, citizenship, inn, phone, city, pointId, transport, consent: true };
}

const notices = {
  accepted: 'ВкусВилл · Приём заявки подтверждён.',
  rejected: 'ВкусВилл · Заявка отклонена.',
  unknown: 'ВкусВилл · Нет подтверждения приёма заявки.',
};

async function notify(env: Env, status: keyof typeof notices) {
  const token = env.TELEGRAM_BOT_TOKEN;
  const chat = env.TELEGRAM_CHAT_ID;
  if (!token || !chat) return;
  try {
    const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chat, text: notices[status] }),
      redirect: 'error', signal: AbortSignal.timeout(5000),
    });
    if (!response.ok || (await response.json() as { ok?: boolean }).ok !== true) console.warn('[vkusvill] notification unavailable');
  } catch {
    console.warn('[vkusvill] notification unavailable');
  }
}

export function createWorker(testChannel?: Channel) {
  return {
    async fetch(request: Request, env: Env, ctx: { waitUntil(task: Promise<void>): void }) {
      const origin = request.headers.get('Origin');
      const headers = new Headers({ 'Cache-Control': 'no-store', Vary: 'Origin' });
      const reply = (status: number, error: string) =>
        Response.json({ ok: false, error }, { status, headers });
      const origins = env.ALLOWED_ORIGINS?.split(',').map(item => item.trim()) ?? [];
      if (origin && !origins.includes(origin)) return reply(403, 'origin_denied');
      if (origin) headers.set('Access-Control-Allow-Origin', origin);
      const path = new URL(request.url).pathname;
      if (path !== '/status' && path !== '/lead') return reply(404, 'not_found');
      if (request.method === 'OPTIONS') {
        headers.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
        headers.set('Access-Control-Allow-Headers', 'Content-Type');
        return new Response(null, { status: 204, headers });
      }
      const channel = testChannel ?? productionChannel(env);
      const referrer = channel ? referrerFrom(env) : null;
      if (path === '/status' && request.method === 'GET') {
        const params = new URL(request.url).searchParams;
        const city = params.get('city');
        const transport = params.get('transport');
        const available = city && (transport === 'auto' || transport === 'bicycle')
          ? points.filter(p => p.city === city).map(({ id, address }) => ({ id, address })) : [];
        const accepting = Boolean(channel && referrer && origins.some(Boolean) && available.length);
        return Response.json({ accepting, points: accepting ? available : [] }, { headers });
      }
      if (path !== '/lead' || request.method !== 'POST') return reply(405, 'method_not_allowed');
      if (!origin) return reply(403, 'origin_denied');
      // When closed, never read the body or issue any outbound requests.
      if (!channel || !referrer) return reply(503, 'intake_unavailable');
      if (request.headers.get('Content-Type')?.split(';')[0].trim() !== 'application/json') {
        return reply(415, 'json_required');
      }
      let data: unknown;
      try {
        data = await smallJson(request);
      } catch (error) {
        if (error instanceof RangeError) return reply(413, 'body_too_large');
        return reply(400, 'invalid_json');
      }
      const lead = parseLead(data, referrer, channel);
      if (!lead) return reply(400, 'invalid_lead');
      if (!testChannel) {
        try {
          const key = request.headers.get('CF-Connecting-IP') || 'unknown';
          if (!(await env.RATE_LIMITER!.limit({ key })).success) return reply(429, 'rate_limited');
          if (!await claim(env.CANDIDATES!, env.DEDUP_SECRET!, lead.inn)) return reply(409, 'duplicate_submission');
        } catch {
          return reply(503, 'intake_unavailable');
        }
      }
      let status: keyof typeof notices = 'unknown';
      try {
        const result = await channel.submit(lead, referrer);
        if (result === 'accepted' || result === 'rejected') status = result;
      } catch {
        // Network errors may include personal data. Do not log or retry them.
      }
      ctx.waitUntil(notify(env, status));
      if (status === 'unknown') return reply(502, 'acceptance_unknown');
      if (status === 'rejected') return reply(422, 'rejected');
      return Response.json({ ok: true }, { headers });
    },
  };
}

// Explicit opt-in and all bindings are required for live requests.
export default createWorker();
