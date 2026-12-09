export class ApiError extends Error {
  constructor(public status: number, public body: { title?: string; code?: string; errors?: { field?: string; message: string }[] } & Record<string, unknown>) {
    super(body?.title ?? `HTTP ${status}`);
  }
}

const TOKEN = 'scos.token';
export const auth = {
  get: () => localStorage.getItem(TOKEN),
  set: (t: string) => localStorage.setItem(TOKEN, t),
  clear: () => localStorage.removeItem(TOKEN),
};

export async function api<T = any>(path: string, init: RequestInit & { json?: unknown; idempotent?: boolean } = {}): Promise<T> {
  const headers: Record<string, string> = { ...(init.headers as Record<string, string>) };
  const t = auth.get();
  if (t) headers.authorization = `Bearer ${t}`;
  if (init.json !== undefined) headers['content-type'] = 'application/json';
  if (init.idempotent) headers['idempotency-key'] = crypto.randomUUID();
  const res = await fetch(`/api/v1${path}`, { ...init, headers, body: init.json !== undefined ? JSON.stringify(init.json) : init.body });
  if (res.status === 401 && !path.startsWith('/auth')) {
    auth.clear();
    if (!location.pathname.startsWith('/login')) location.href = '/login';
  }
  const ct = res.headers.get('content-type') ?? '';
  const body = ct.includes('json') ? await res.json() : await res.text();
  if (!res.ok) throw new ApiError(res.status, typeof body === 'string' ? { title: body } : body);
  return body as T;
}

export const get = <T = any>(p: string) => api<T>(p);
export const post = <T = any>(p: string, json?: unknown, idempotent = false) => api<T>(p, { method: 'POST', json: json ?? {}, idempotent });
export const patch = <T = any>(p: string, json: unknown, version?: number) => api<T>(p, { method: 'PATCH', json, headers: version ? { 'if-match': String(version) } : {} });
export const put = <T = any>(p: string, json: unknown) => api<T>(p, { method: 'PUT', json });
export const del = <T = any>(p: string) => api<T>(p, { method: 'DELETE' });
