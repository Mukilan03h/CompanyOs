import { buildApp } from '../src/app.ts';
import { openDb } from '../src/db.ts';

export async function boot() {
  const db = await openDb({ memory: true });
  const built = await buildApp({ db, seed: true, relay: false });
  const { app } = built;
  const tokens = new Map<string, string>();
  async function login(email: string) {
    if (!tokens.has(email)) {
      const r = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { email } });
      if (r.statusCode !== 200) throw new Error(`login ${email}: ${r.body}`);
      tokens.set(email, r.json().token);
    }
    return tokens.get(email)!;
  }
  function as(email: string) {
    const call = async (method: string, url: string, payload?: unknown, headers: Record<string, string> = {}) => {
      const res = await app.inject({ method: method as 'GET', url, payload: payload as object, headers: { authorization: `Bearer ${await login(email)}`, ...headers } });
      let body: any;
      try {
        body = res.json();
      } catch {
        body = res.body;
      }
      return { status: res.statusCode, body };
    };
    return {
      get: (u: string) => call('GET', u),
      post: (u: string, p?: unknown, h?: Record<string, string>) => call('POST', u, p ?? {}, h),
      patch: (u: string, p: unknown, h?: Record<string, string>) => call('PATCH', u, p, h),
      put: (u: string, p: unknown) => call('PUT', u, p),
      del: (u: string) => call('DELETE', u),
    };
  }
  return { ...built, as, close: () => app.close() };
}

export const U = {
  admin: 'aarav@acme.dev',
  ceo: 'priya@acme.dev',
  cfo: 'vikram@acme.dev',
  salesmgr: 'neha@acme.dev',
  rep: 'rohan@acme.dev',
  rep2: 'tara@acme.dev',
  architect: 'arjun@acme.dev',
  dh: 'sanjay@acme.dev',
  pm: 'ananya@acme.dev',
  pm2: 'rahul@acme.dev',
  rm: 'meera@acme.dev',
  dev1: 'karthik@acme.dev',
  dev2: 'divya@acme.dev',
  lm: 'farah@acme.dev',
  billing: 'sunita@acme.dev',
  controller: 'deepak@acme.dev',
  auditor: 'leela@acme.dev',
  customer: 'maria@globexretail.example',
};
