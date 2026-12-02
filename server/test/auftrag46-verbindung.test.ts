/* Auftrag 46, Punkt 9: Verbindungen bleiben verbunden. Nachgestellt: Netz weg, 500, 401, invalid_grant, rotierendes Refresh-Token,
   gleichzeitiges Speichern, nächtliches Erneuern. Nur eine echte Ablehnung heißt „neu verbinden“. */
import { test, expect, describe, beforeEach, afterEach, vi } from 'vitest';
import { makeEnv, call } from './multiuser.test';
import { syncProvider, refreshConnections } from '../src/connect';

const SECRETS = { PUBLIC_URL: 'https://app.test', OURA_CLIENT_ID: 'o', OURA_CLIENT_SECRET: 's', DROPBOX_APP_KEY: 'd', DROPBOX_APP_SECRET: 's', WHOOP_CLIENT_ID: 'w', WHOOP_CLIENT_SECRET: 's', WITHINGS_CLIENT_ID: 'w', WITHINGS_CLIENT_SECRET: 's', POLAR_CLIENT_ID: 'p', POLAR_CLIENT_SECRET: 's' } as any;
const json = (o: any, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } });
let onToken: (body: URLSearchParams) => Response | Promise<Response>; let onData: (auth: string, url: URL) => Response | null; let refreshes = 0;
const wrap = (p: string, t: any) => (p === 'withings' ? { status: 0, body: t } : t);
beforeEach(() => {
  refreshes = 0; onData = () => null;
  vi.stubGlobal('fetch', async (input: any, init: any = {}) => {
    const url = new URL(typeof input === 'string' ? input : input.url); const body = new URLSearchParams(String(init.body || ''));
    if (/token|v2\/oauth2/.test(url.pathname)) { if (body.get('grant_type') === 'refresh_token') refreshes++; return onToken(body); }
    const auth = String((init.headers || {}).Authorization || ''); const r = onData(auth, url); if (r) return r;
    if (/withings/.test(url.host)) return json({ status: 0, body: { measuregrps: [], series: [] } });
    if (/dropboxapi/.test(url.host)) return /get_metadata/.test(url.pathname) ? json({ '.tag': 'folder', path_display: '/Apps/HealthFit' }) : json({ entries: [], cursor: 'c', has_more: false });
    return json({ data: [], records: [] });
  });
});
afterEach(() => vi.unstubAllGlobals());
async function connect(p: string, expires_in = 1) {
  const env = makeEnv(SECRETS); const { token } = (await call(env, 'POST', '/api/setup', { name: 'iPhone' })).data;
  onToken = () => json(wrap(p, { access_token: 'A0', refresh_token: 'R0', expires_in, account_id: 'x', userid: 1 }));
  const s = await call(env, 'POST', `/api/connect/${p}/start`, {}, token); const state = new URL(s.data.url).searchParams.get('state');
  const worker = (await import('../src/index')).default;
  await worker.fetch(new Request(`https://app.test/api/connect/${p}/callback?code=c&state=${state}`), env as any, { waitUntil() {} } as any);
  const st = () => (env as any).DB.db.prepare('SELECT status, last_error, expires_at, last_ok_at FROM connections WHERE provider = ?').get(p);
  const expire = () => (env as any).DB.db.prepare('UPDATE connections SET expires_at = ? WHERE provider = ?').run(Date.now() - 1000, p);
  refreshes = 0; return { env: env as any, st, expire };
}

describe.each(['oura', 'dropbox', 'whoop', 'withings'])('%s', p => {
  test('Netz weg bzw. 500 beim Erneuern: vorübergehend gestört, danach von selbst wieder verbunden', async () => {
    for (const bad of [() => { throw new TypeError('fetch failed'); }, () => json({ error: 'server_error' }, 500), () => json({}, 503)]) {
      const c = await connect(p); c.expire(); onToken = bad as any;
      await syncProvider(c.env, 1, p as any).catch(() => {});
      expect(c.st().status).toBe('error'); expect(refreshes).toBeGreaterThanOrEqual(2);
      onToken = () => json(wrap(p, { access_token: 'A1', refresh_token: 'R1', expires_in: 9999 }));
      await syncProvider(c.env, 1, p as any); expect(c.st().status).toBe('connected');
    }
  }, 60000);
  test('echte Ablehnung (invalid_grant) → neu verbinden', async () => {
    const c = await connect(p); c.expire();
    onToken = () => (p === 'withings' ? json({ status: 401, error: 'invalid refresh_token' }) : json({ error: 'invalid_grant' }, 400));
    await syncProvider(c.env, 1, p as any).catch(() => {}); expect(c.st().status).toBe('reauth');
  });
  test('401 beim Abruf: erst erneuern; nur wenn es danach noch 401 ist, neu verbinden', async () => {
    if (p === 'withings') return; // meldet Fehler im Text, nicht per 401
    const c = await connect(p, 99999);
    onToken = () => json(wrap(p, { access_token: 'A1', refresh_token: 'R1', expires_in: 9999 }));
    onData = auth => (auth === 'Bearer A1' ? null : json({}, 401));
    await syncProvider(c.env, 1, p as any); expect(c.st().status).toBe('connected');
    onData = () => json({}, 401); await syncProvider(c.env, 1, p as any).catch(() => {}); expect(c.st().status).toBe('reauth');
  });
  test('rotierendes Refresh-Token: jedes gilt nur einmal, auch bei gleichzeitigen Abrufen', async () => {
    const c = await connect(p); let cur = 'R0', n = 0;
    onToken = async b => { const ok = b.get('refresh_token') === cur; if (!ok) return p === 'withings' ? json({ status: 401, error: 'invalid refresh_token' }) : json({ error: 'invalid_grant' }, 400); cur = 'R' + ++n; await new Promise(r => setTimeout(r, 5)); return json(wrap(p, { access_token: 'A' + n, refresh_token: cur, expires_in: 9999 })); };
    for (let i = 0; i < 3; i++) { c.expire(); await Promise.all([syncProvider(c.env, 1, p as any).catch(() => {}), syncProvider(c.env, 1, p as any).catch(() => {})]); expect(c.st().status).toBe('connected'); }
  });
  test('täglich vor Ablauf erneuern, auch ohne Abruf', async () => {
    const c = await connect(p); onToken = () => json(wrap(p, { access_token: 'A1', refresh_token: 'R1', expires_in: 10 * 86400 }));
    c.env.DB.db.prepare('UPDATE connections SET expires_at = ?').run(Date.now() + 20 * 3600000); refreshes = 0;
    await refreshConnections(c.env); expect(refreshes).toBe(1); expect(c.st().expires_at).toBeGreaterThan(Date.now() + 9 * 86400000);
    await refreshConnections(c.env); expect(refreshes).toBe(1);
  });
});
