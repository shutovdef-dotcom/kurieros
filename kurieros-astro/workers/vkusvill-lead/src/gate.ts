type GateState = {
  blockConcurrencyWhile<T>(fn: () => Promise<T>): Promise<T>;
  storage: {
    get(key: string): Promise<number | undefined>;
    put(key: string, value: number): Promise<void>;
    setAlarm(timestamp: number): Promise<void>;
    deleteAll(): Promise<void>;
  };
};

export type GateNamespace = {
  idFromName(name: string): unknown;
  get(id: unknown): { fetch(url: string): Promise<Response> };
};

// One opaque Durable Object per candidate, independent of job, city and transport.
// The lock survives a lost browser confirmation. No application fields are stored.
export class CandidateGate {
  constructor(private state: GateState) {}

  async fetch() {
    return this.state.blockConcurrencyWhile(async () => {
      const now = Date.now();
      if ((await this.state.storage.get('until') ?? 0) > now) return new Response(null, { status: 409 });
      const until = now + 24 * 3600 * 1000;
      await this.state.storage.setAlarm(until);
      await this.state.storage.put('until', until);
      return new Response(null, { status: 201 });
    });
  }

  async alarm() {
    await this.state.blockConcurrencyWhile(async () => {
      const until = await this.state.storage.get('until');
      if (!until || until <= Date.now()) await this.state.storage.deleteAll();
      else await this.state.storage.setAlarm(until);
    });
  }
}

export async function claim(namespace: GateNamespace, secret: string, inn: string) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const digest = await crypto.subtle.sign('HMAC', key, enc.encode(inn));
  const tag = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  const gate = namespace.get(namespace.idFromName(tag));
  const res = await gate.fetch('https://candidate.internal/claim');
  if (res.status === 409) return false;
  if (res.status !== 201) throw new Error('gate_unavailable');
  return true;
}
