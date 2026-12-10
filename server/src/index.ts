import { entitlements, FEATURE_KEYS } from '../../shared/features';
/* Server: Geräte-Login, Datensatz-Sync, Backup, Datenabruf, Coach, Mitteilungen.
   Mehrere Nutzer, aber keine offene Registrierung: neue Nutzer nur mit Einladungscode.
   Geheimnisse nur über env (Cloudflare-Secrets). */
import { type Env, berlinDate, berlinParts, putRecords, getMeta, setMeta, activeUsers, touchRecord, gateChanges, watchMapFlag, setWatchMapFlag, type Change } from './store';
import { setWatchMapOn } from '../../shared/intervals';
import { HttpError, json, corsHeaders, readJson } from './http';
import { type Auth, authDevice, setup, createPairCode, redeemPairCode, createInvite, listInvites } from './auth';
import { runImport, intervalsCreds } from './intervals';
import { runDaily, runWeekly, loadState, runAnalysis, dataSignature } from './coach';
import { notifyTick, queueAfterImport, queueAdjustments, queueAchievements, checkAchievements, deliverAll, dropReplaced, newMid } from './notify';
import { vapidPublicKey } from './webpush';
import { logError, recentErrors, scrub } from './errlog';
import { extraRoutes, publicRoutes, scheduledExtras, onRecordsChanged } from './extensions';
import { runDataCheck } from './datacheck';
import { withTz, userTz } from './tz';
import { mergeVersions, MERGE_KINDS } from '../../shared/merge3';
import { connectionsStatus, publicCatalog, refreshConnections, reauthReminders } from './connect';
import { beat, operatorTick } from './operator';
import { BRAND } from '../../shared/brand';
import { feedbackRoutes } from './feedback';
import { accountRoutes, makeRecovery, recover, purgeDeleted } from './account';
import { SYNC_KINDS } from '../../shared/kinds';

const KINDS = new Set(SYNC_KINDS);
const BACKUP_KEEP_DAYS = 30;

/* ---------- Sync ---------- */
function validChange(c: any): boolean {
  return c && KINDS.has(c.kind) && typeof c.key === 'string' && c.key.length > 0 && c.key.length <= 200 &&
    Number.isFinite(c.updatedAt) && c.updatedAt > 0 && (c.deleted ? true : c.data !== undefined);
}
/* Auftrag 22: Änderung mit Ausgangsstand (base) gegen den gespeicherten Stand zusammenführen. Gelöschtes bleibt gelöscht (neuere Löschung gewinnt wie bisher). */
export async function mergeConcurrent(env: Env, uid: number, changes: any[]): Promise<number> {
  const cand = changes.filter(c => c && !c.deleted && c.base !== undefined && MERGE_KINDS.has(c.kind));
  let n = 0;
  for (const c of cand) {
    const row: any = await env.DB.prepare('SELECT data, updated_at, deleted FROM records WHERE user_id = ? AND kind = ? AND key = ?').bind(uid, c.kind, c.key).first();
    if (row && !row.deleted && row.data != null) {
      const r = mergeVersions(c.base, c.data, c.updatedAt, JSON.parse(String(row.data)), Number(row.updated_at) || 0);
      c.data = r.data; c.updatedAt = r.updatedAt; if (r.merged) n++;
    }
  }
  for (const c of changes) if (c && 'base' in c) delete c.base;
  return n;
}
async function changesSince(env: Env, uid: number, since: number, limit: number) {
  const rows = await env.DB.prepare('SELECT kind, key, data, updated_at, deleted, rev FROM records WHERE user_id = ? AND rev > ? ORDER BY rev LIMIT ?')
    .bind(uid, since, limit + 1).all();
  const list = rows.results || [];
  const more = list.length > limit;
  const page = more ? list.slice(0, limit) : list;
  return {
    more,
    cursor: page.length ? page[page.length - 1].rev : since,
    records: page.map((r: any) => ({ kind: r.kind, key: r.key, data: r.deleted ? null : JSON.parse(r.data), updatedAt: r.updated_at, deleted: !!r.deleted }))
  };
}

/* ---------- Test-Nutzer zurücksetzen oder löschen (nur Betreiber) ---------- */
/* Zurücksetzen: alle Datensätze als gelöscht markieren (die Geräte löschen sie beim nächsten Sync), Verbindungen und Schlüssel
   entfernen, Zeitpunkt merken. Die Geräte bleiben angemeldet und starten danach mit dem Fragebogen. */
export async function resetUser(env: Env, uid: number): Promise<number> {
  const rows = await env.DB.prepare('SELECT kind, key FROM records WHERE user_id = ? AND deleted = 0').bind(uid).all();
  const t = Date.now();
  const changes: Change[] = (rows.results || []).map((r: any, i: number) => ({ kind: r.kind, key: r.key, deleted: true, updatedAt: t + i }));
  if (changes.length) await putRecords(env, uid, changes);
  for (const tbl of ['connections', 'ingest_keys', 'blobs', 'backups', 'push_log', 'push_queue', 'push_gone', 'push_deliveries', 'ai_usage', 'wai_usage', 'oauth_states']) await env.DB.prepare('DELETE FROM ' + tbl + ' WHERE user_id = ?').bind(uid).run();
  await env.DB.prepare("DELETE FROM user_meta WHERE user_id = ? AND k <> 'reset_at'").bind(uid).run();
  await setMeta(env, uid, 'reset_at', t);
  return changes.length;
}
export async function deleteUser(env: Env, uid: number): Promise<void> {
  for (const tbl of ['records', 'connections', 'ingest_keys', 'blobs', 'backups', 'push_log', 'push_queue', 'push_subs', 'push_gone', 'push_deliveries', 'ai_usage', 'wai_usage', 'oauth_states', 'user_meta', 'devices', 'pair_codes', 'feedback']) await env.DB.prepare('DELETE FROM ' + tbl + ' WHERE user_id = ?').bind(uid).run();
  await env.DB.prepare("DELETE FROM users WHERE id = ? AND role <> 'admin'").bind(uid).run();
}

/* ---------- Backup ---------- */
export async function dailyBackup(env: Env, uid: number) {
  const day = berlinDate();
  const rows = await env.DB.prepare('SELECT kind, key, data, updated_at FROM records WHERE user_id = ? AND deleted = 0').bind(uid).all();
  const records = (rows.results || []).map((r: any) => ({ kind: r.kind, key: r.key, data: JSON.parse(r.data), updatedAt: r.updated_at }));
  if (!records.length) return { day, count: 0 };
  // Auftrag 21: unveränderter Datenstand → keine neue Kopie (spart bei vielen Nutzern den meisten Speicher)
  const sig = String(records.length) + ':' + records.reduce((m: number, r: any) => Math.max(m, r.updatedAt || 0), 0);
  const prev = await getMeta(env, uid, 'backup_sig');
  if (prev && prev.sig === sig && prev.day >= berlinDate(Date.now() - 6 * 86400000)) return { day, count: records.length, unchanged: true };
  await env.DB.prepare('INSERT OR REPLACE INTO backups (user_id, day, created_at, data) VALUES (?, ?, ?, ?)').bind(uid, day, Date.now(), JSON.stringify(records)).run();
  await setMeta(env, uid, 'backup_sig', { sig, day });
  // Auftrag 21: 7 Tage täglich, danach nur Sonntage bis 30 Tage
  const cutoff = berlinDate(Date.now() - BACKUP_KEEP_DAYS * 86400000), week = berlinDate(Date.now() - 7 * 86400000);
  await env.DB.prepare('DELETE FROM backups WHERE user_id = ? AND day < ?').bind(uid, cutoff).run();
  const old = await env.DB.prepare('SELECT day FROM backups WHERE user_id = ? AND day < ?').bind(uid, week).all();
  for (const r of (old.results || []) as any[]) if (new Date(r.day + 'T12:00:00Z').getUTCDay() !== 0) await env.DB.prepare('DELETE FROM backups WHERE user_id = ? AND day = ?').bind(uid, r.day).run();
  return { day, count: records.length };
}
export async function nightly(env: Env) {
  // Auftrag 46: alle Verbindungen vor Ablauf erneuern (auch von Nutzern, bei denen gerade nichts abgerufen wird)
  try { await refreshConnections(env); } catch (e) { await logError(env, 'server', (e as Error).message, 'refresh'); }
  for (const uid of await activeUsers(env)) await withTz(await userTz(env, uid), async () => { try { await dailyBackup(env, uid); } catch (e) { await logError(env, 'server', (e as Error).message, 'backup', { uid }); } });
  // Auftrag 22: täglicher Daten-Check (nach der Sicherung, damit ein sicherer Fix immer eine Sicherung davor hat)
  for (const uid of await activeUsers(env)) await withTz(await userTz(env, uid), async () => { try { await runDataCheck(env, uid); } catch (e) { await logError(env, 'server', (e as Error).message, 'datacheck', { uid }); } });
  await env.DB.prepare('DELETE FROM pair_codes WHERE expires_at < ?').bind(Date.now()).run();
  await env.DB.prepare('DELETE FROM pair_attempts WHERE ts < ?').bind(Date.now() - 86400000).run();
  await env.DB.prepare('DELETE FROM push_log WHERE day < ?').bind(berlinDate(Date.now() - 14 * 86400000)).run();
  // Auftrag 31: Anmeldungen von Geräten, die es nicht mehr gibt (neu verbunden, abgemeldet), bekommen nichts mehr
  await env.DB.prepare('DELETE FROM push_subs WHERE device_id NOT IN (SELECT id FROM devices)').run();
  // Auftrag 33: alte Kennung desselben Geräts (ersetzt, lange nicht gesehen) bekommt nichts mehr; Empfangsprotokoll 14 Tage
  for (const uid of await activeUsers(env)) { try { await dropReplaced(env, uid); } catch (e) { /* nächste Nacht */ } }
  await env.DB.prepare('DELETE FROM push_deliveries WHERE sent_at < ?').bind(Date.now() - 14 * 86400000).run();
  await env.DB.prepare('DELETE FROM oauth_states WHERE created_at < ?').bind(Date.now() - 3600000).run();
  await purgeDeleted(env);
  await beat(env, 'nightly');
}

/* ---------- Routen ---------- */
async function route(req: Request, env: Env, url: URL, ctx: any): Promise<any> {
  const p = url.pathname.replace(/\/+$/, '');
  const M = req.method;

  if (p === '/api/health' && M === 'GET') {
    const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM devices').first();
    return { ok: true, setup: (n && n.n) > 0, time: Date.now(), app: BRAND.name, env: env.ENVIRONMENT || 'production', freeAi: !!env.AI };
  }
  // Öffentlicher VAPID-Schlüssel (kein Geheimnis)
  if (p === '/api/push/key' && M === 'GET') {
    if (!env.VAPID_PRIVATE_JWK) throw new HttpError(503, 'Mitteilungen sind gerade nicht verfügbar.');
    return { key: vapidPublicKey(env) };
  }
  /* Auftrag 33: Empfangsbestätigung vom Service Worker („Mitteilung ist auf dem Gerät angekommen und angezeigt“). Der Service Worker hat
     keinen Geräte-Schlüssel; jede Mitteilung trägt dafür einen eigenen zufälligen Empfangs-Schlüssel (nur für diese Mitteilung und dieses Gerät). */
  if (p === '/api/push/receipt' && M === 'POST') {
    const body: any = await readJson(req).catch(() => ({}));
    const tk = String((body && body.t) || '');
    if (!/^[A-Za-z0-9_-]{20,64}$/.test(tk)) throw new HttpError(400, 'Ungültige Bestätigung');
    const r: any = await env.DB.prepare('UPDATE push_deliveries SET received_at = COALESCE(received_at, ?) WHERE token = ?').bind(Date.now(), tk).run();
    return { ok: !!(r && r.meta && r.meta.changes) };
  }
  if (p === '/api/setup' && M === 'POST') {
    const r: any = await setup(env, await readJson(req), req.headers.get('CF-Connecting-IP') || req.headers.get('X-Forwarded-For') || 'local');
    // Neues Konto: Wiederherstellungscode gleich mitgeben (wird einmal angezeigt)
    if (r.newUser || !(await env.DB.prepare('SELECT 1 FROM recovery WHERE user_id = ?').bind(r.userId).first())) r.recoveryCode = await makeRecovery(env, r.userId);
    return r;
  }
  if (p === '/api/recover' && M === 'POST') return await recover(env, await readJson(req));
  if (p === '/api/pair/redeem' && M === 'POST') return await redeemPairCode(env, await readJson(req));

  // Auftrag 15: welche Dienste sich verbinden lassen (ohne Anmeldung, ohne technische Angaben) – für Geräte ohne Konto
  if (p === '/api/connect/catalog' && M === 'GET') return { connections: publicCatalog(await connectionsStatus(env, 0)) };
  // Öffentliche Routen der Erweiterungen (OAuth-Rückkehr, Webhooks, Kurzbefehl mit eigenem Schlüssel)
  const pub = await publicRoutes(req, env, url, p, ctx);
  if (pub !== undefined) return pub;

  // Ab hier nur mit Geräte-Schlüssel
  const a: Auth = await authDevice(req, env);
  const uid = a.uid;
  // Auftrag 43: zu viele Anfragen eines Nutzers bremsen (je Server-Instanz, ohne Datenbank-Schreibzugriff)
  if (!allowRequest(uid, Date.now(), +(env as any).USER_RATE_PER_MIN || USER_RATE_PER_MIN)) throw new HttpError(429, 'Zu viele Anfragen in kurzer Zeit. Bitte kurz warten.');

  if (p === '/api/me' && M === 'GET') {
    const u = await env.DB.prepare('SELECT name, role, features, test FROM users WHERE id = ?').bind(uid).first();
    const features = JSON.parse((u && u.features) || '{}');
    // Posteingang: neue Meldungen (Betreiber) bzw. ungelesene Antworten (Nutzer)
    const fbNew = a.role === 'admin' ? await env.DB.prepare("SELECT COUNT(*) AS n FROM feedback WHERE status = 'neu'").first() : null;
    const fbRep = await env.DB.prepare('SELECT COUNT(*) AS n FROM feedback WHERE user_id = ? AND reply IS NOT NULL AND reply_seen = 0').bind(uid).first();
    return { deviceId: a.deviceId, name: a.deviceName, userId: uid, role: a.role, test: !!(u && u.test), features, entitlements: entitlements(a.role, features), resetAt: (await getMeta(env, uid, 'reset_at')) || null, flags: { watchMap: await watchMapFlag(env) }, feedbackNew: fbNew ? fbNew.n : 0, repliesUnseen: fbRep ? fbRep.n : 0, time: Date.now() };
  }
  // Abmelden: dieses Gerät entfernen (Nutzerwechsel auf dem Gerät)
  if (p === '/api/devices/self/logout' && M === 'POST') {
    await env.DB.prepare('DELETE FROM push_subs WHERE device_id = ?').bind(a.deviceId).run();
    await env.DB.prepare('DELETE FROM devices WHERE id = ?').bind(a.deviceId).run();
    return { ok: true };
  }
  // „Fehler melden / Idee“ und Posteingang des Betreibers (server/src/feedback.ts)
  const fbr = await feedbackRoutes(req, env, p, a);
  if (fbr !== undefined) return fbr;
  const acc = await accountRoutes(req, env, p, a);
  if (acc !== undefined) return acc;
  // Fehlerprotokoll der App (ohne Gesundheitsdaten)
  if (p === '/api/log' && M === 'POST') {
    const body = await readJson(req);
    const list = Array.isArray(body.errors) ? body.errors.slice(0, 10) : [];
    for (const e of list) await logError(env, 'app', e && e.msg, e && e.where, { version: e && e.version, view: e && e.view, uid });
    return { ok: true, logged: list.length };
  }
  if (p === '/api/log' && M === 'GET') return { errors: await recentErrors(env, a.role === 'admin' ? null : uid, 50) };

  if (p === '/api/pair/create' && M === 'POST') return await createPairCode(env, a);
  if (p === '/api/invites' && M === 'POST') return await createInvite(env, a, (await readJson(req)).note);
  if (p === '/api/invites' && M === 'GET') return await listInvites(env, a);
  // Admin: Nutzer und ihre Freischaltungen (Tester kostenlos freischalten; später ersetzt ein Kauf das)
  if (p.startsWith('/api/admin/')) {
    if (a.role !== 'admin') throw new HttpError(403, 'Nur der Betreiber darf das.');
    // Auftrag 50: Server-Einstellungen (Schalter), z. B. neue Uhr-Zuordnung aus: POST {"watchMap": false}
    if (p === '/api/admin/flags' && M === 'GET') return { watchMap: await watchMapFlag(env) };
    if (p === '/api/admin/flags' && M === 'POST') { const b = await readJson(req); if (typeof b.watchMap === 'boolean') await setWatchMapFlag(env, b.watchMap); return { watchMap: await watchMapFlag(env) }; }
    if (p === '/api/admin/users' && M === 'GET') {
      const rows = await env.DB.prepare('SELECT u.id, u.name, u.role, u.features, u.created_at, u.test, (SELECT COUNT(*) FROM devices d WHERE d.user_id = u.id) AS devices, (SELECT MAX(last_seen) FROM devices d WHERE d.user_id = u.id) AS last_seen, (SELECT version FROM devices d WHERE d.user_id = u.id ORDER BY last_seen DESC LIMIT 1) AS version, (SELECT COUNT(*) FROM feedback f WHERE f.user_id = u.id) AS reports FROM users u ORDER BY u.id').all();
      return { users: (rows.results || []).map((r: any) => { const f = JSON.parse(r.features || '{}'); return { id: r.id, name: r.name, role: r.role, test: !!r.test, devices: r.devices, lastSeen: r.last_seen || null, version: r.version || null, reports: r.reports || 0, features: f, entitlements: entitlements(r.role, f), createdAt: r.created_at, self: r.id === uid }; }) };
    }
    // Auftrag 22: Daten-Check sofort für alle Nutzer (sonst nachts); Ergebnis gruppiert, ohne Gesundheitswerte
    if (p === '/api/admin/datacheck' && M === 'POST') {
      const out: any[] = [];
      for (const u of await activeUsers(env)) await withTz(await userTz(env, u), async () => { try { const r = await runDataCheck(env, u); out.push({ user: u, groups: r.groups || [], fixed: r.fixed || 0, segments: r.segments || 0, skippedWrite: !!r.skippedWrite }); } catch (e) { out.push({ user: u, error: String((e as Error).message).slice(0, 160) }); } });
      return { users: out };
    }
    /* Auftrag 31: Mitteilungen im Überblick – wer hat aktive Anmeldungen, letzte Zustellung, Sendefehler (ohne Inhalte) */
    if (p === '/api/admin/push' && M === 'GET') {
      const subs: any = await env.DB.prepare('SELECT s.user_id, s.device_id, u.name AS user_name, d.name AS device, d.last_seen, s.created_at, s.last_status, s.last_at, s.last_ok_at, s.fails, s.last_error FROM push_subs s LEFT JOIN users u ON u.id = s.user_id LEFT JOIN devices d ON d.id = s.device_id ORDER BY s.user_id').all();
      const gone: any = await env.DB.prepare('SELECT g.user_id, u.name AS user_name, d.name AS device, g.at, g.status, g.reason FROM push_gone g LEFT JOIN users u ON u.id = g.user_id LEFT JOIN devices d ON d.id = g.device_id WHERE g.at > ? ORDER BY g.at DESC').bind(Date.now() - 30 * 86400000).all();
      // Auftrag 33: je Nutzer geplant / gesendet / angenommen (Apple bzw. Google) / angekommen (Bestätigung des Geräts)
      const week: any = await env.DB.prepare(`SELECT l.user_id, COUNT(*) AS planned, SUM(CASE WHEN l.skipped IS NULL THEN 1 ELSE 0 END) AS n, SUM(CASE WHEN l.delivered > 0 THEN 1 ELSE 0 END) AS ok, SUM(CASE WHEN l.delivered = 0 THEN 1 ELSE 0 END) AS failed,
        SUM(CASE WHEN EXISTS (SELECT 1 FROM push_deliveries d WHERE d.user_id = l.user_id AND d.mid = l.mid AND d.received_at IS NOT NULL) THEN 1 ELSE 0 END) AS rec
        FROM push_log l WHERE l.day >= ? GROUP BY l.user_id`).bind(berlinDate(Date.now() - 7 * 86400000)).all();
      const recv: any = await env.DB.prepare('SELECT device_id, MAX(received_at) AS at FROM push_deliveries WHERE received_at IS NOT NULL GROUP BY device_id').all();
      const recvAt = new Map(((recv.results || []) as any[]).map(x => [x.device_id, x.at]));
      const recent: any = await env.DB.prepare(`SELECT d.user_id, u.name AS user_name, d.mid, d.type, MIN(d.sent_at) AS sent_at, COUNT(*) AS n, SUM(d.accepted) AS acc, SUM(CASE WHEN d.received_at IS NOT NULL THEN 1 ELSE 0 END) AS rec
        FROM push_deliveries d LEFT JOIN users u ON u.id = d.user_id WHERE d.sent_at > ? GROUP BY d.user_id, d.mid ORDER BY sent_at DESC LIMIT 25`).bind(Date.now() - 7 * 86400000).all();
      const users: any = await env.DB.prepare('SELECT COUNT(*) AS n FROM users WHERE COALESCE(test, 0) = 0').first();
      // Auftrag 49: Protokoll mit Titel, Text (ohne Gesundheitswerte) und Auslöser
      const plog: any = await env.DB.prepare('SELECT l.user_id, u.name AS user_name, l.key, l.day, l.type, l.sent_at, l.delivered, l.skipped, l.title, l.body, l.reason FROM push_log l LEFT JOIN users u ON u.id = l.user_id WHERE l.day >= ? ORDER BY l.sent_at DESC LIMIT 60').bind(berlinDate(Date.now() - 7 * 86400000)).all();
      const list = (subs.results || []) as any[];
      return { configured: !!env.VAPID_PRIVATE_JWK, users: (users && users.n) || 0, usersWithPush: new Set(list.map(x => x.user_id)).size, subs: list.length, failing: list.filter(x => (x.fails || 0) > 0).length,
        list: list.map(x => ({ userId: x.user_id, user: x.user_name || ('Nutzer ' + x.user_id), device: x.device || 'Gerät', since: x.created_at, lastStatus: x.last_status, lastAt: x.last_at, lastOkAt: x.last_ok_at, fails: x.fails || 0, lastError: x.last_error || null, lastSeen: x.last_seen || null, lastReceivedAt: recvAt.get(x.device_id) || null })),
        recent: ((recent.results || []) as any[]).map(x => ({ userId: x.user_id, user: x.user_name || ('Nutzer ' + x.user_id), mid: x.mid, type: x.type, sentAt: x.sent_at, devices: x.n, accepted: x.acc || 0, received: x.rec || 0 })),
        expired: ((gone.results || []) as any[]).map(x => ({ userId: x.user_id, user: x.user_name || ('Nutzer ' + x.user_id), device: x.device || 'Gerät', at: x.at, status: x.status, reason: x.reason || null })),
        week: ((week.results || []) as any[]).map(x => ({ userId: x.user_id, planned: x.planned, sent: x.n || 0, delivered: x.ok || 0, accepted: x.ok || 0, received: x.rec || 0, failed: x.failed || 0 })),
        log: ((plog.results || []) as any[]).map(x => ({ userId: x.user_id, user: x.user_name || ('Nutzer ' + x.user_id), key: x.key, day: x.day, type: x.type, sentAt: x.sent_at, delivered: x.delivered, skipped: x.skipped || null, title: x.title || null, body: x.body || null, reason: x.reason || null })) };
    }
    const apt = /^\/api\/admin\/push\/test\/(\d+)$/.exec(p);
    if (apt && M === 'POST') {
      if (!env.VAPID_PRIVATE_JWK) throw new HttpError(503, 'Mitteilungen sind gerade nicht verfügbar.');
      const mid = newMid('test-admin'), day = berlinDate(Date.now());
      await env.DB.prepare('INSERT OR IGNORE INTO push_log (user_id, key, day, type, sent_at, delivered, mid) VALUES (?, ?, ?, ?, ?, NULL, ?)').bind(+apt[1], mid, day, 'test', Date.now(), mid).run();
      const r = await deliverAll(env, +apt[1], { title: BRAND.name, body: 'Test vom Betreiber: Mitteilungen kommen an. 💪', url: './?go=heute', tag: 'test-admin' }, { mid, day, type: 'test', urgency: 'high', ttl: 600 });
      await env.DB.prepare('UPDATE push_log SET delivered = ? WHERE user_id = ? AND day = ? AND key = ?').bind(r.delivered, +apt[1], day, mid).run();
      return { mid, delivered: r.delivered, results: r.results.map(x => ({ ok: x.ok, status: x.status, reason: x.reason, gone: x.gone })) };
    }
    // Test-Nutzer: Einladung erzeugen (der Tester richtet sich damit selbst ein)
    if (p === '/api/admin/testusers' && M === 'POST') return await createInvite(env, a, (await readJson(req)).note || 'Test-Nutzer', true);
    /* Auftrag 28: Korrekturen an Nutzerdaten nur noch als normale Änderung mit Zeitstempel – derselbe Weg wie der Abgleich der Geräte
       (Prüfung, feldweises Zusammenführen mit „base“, neue Revision). Die Geräte übernehmen sie beim nächsten Abgleich wie eine Änderung
       von einem anderen Gerät; noch nicht hochgeladene Eingaben auf den Geräten bleiben erhalten. Nie mehr direkt in die Datenbank schreiben.
       Aufruf: scripts/korrektur.mjs (mit Sicherung vorher). */
    const cm = /^\/api\/admin\/users\/(\d+)\/changes$/.exec(p);
    if (cm && M === 'POST') {
      const target = +cm[1];
      if (!(await env.DB.prepare('SELECT 1 FROM users WHERE id = ?').bind(target).first())) throw new HttpError(404, 'Nutzer nicht gefunden.');
      const body = await readJson(req);
      const at = Date.now();
      const list: any[] = (Array.isArray(body.changes) ? body.changes : []).map((c: any) => ({ kind: c && c.kind, key: c && c.key, data: c && c.data, deleted: !!(c && c.deleted), updatedAt: at, ...(c && c.base !== undefined ? { base: c.base } : {}) }));
      if (!list.length || list.length > 200) throw new HttpError(400, 'Zwischen 1 und 200 Änderungen.');
      const bad = list.find(c => !validChange(c));
      if (bad) throw new HttpError(400, 'Ungültiger Datensatz: ' + String(bad.kind) + '/' + String(bad.key));
      const merged = await mergeConcurrent(env, target, list);
      await putRecords(env, target, list);
      const job = onRecordsChanged(env, target, list, 'korrektur');
      if (ctx && ctx.waitUntil) ctx.waitUntil(job); else await job;
      await logError(env, 'korrektur', list.map(c => c.kind + '/' + c.key + (c.deleted ? ' gelöscht' : '')).join(', ') + (body.reason ? ' – ' + body.reason : ''), 'admin', { uid: target });
      return { ok: true, updatedAt: at, merged, changes: list.map(c => ({ kind: c.kind, key: c.key, deleted: c.deleted, data: c.data, updatedAt: c.updatedAt })) };
    }
    const um = /^\/api\/admin\/users\/(\d+)(?:\/(reset))?$/.exec(p);
    if (um) {
      const target = +um[1];
      if (target === uid || target === 1) throw new HttpError(400, 'Das eigene Konto kann hier nicht zurückgesetzt oder gelöscht werden.');
      if (um[2] === 'reset' && M === 'POST') return { ok: true, removed: await resetUser(env, target) };
      if (!um[2] && M === 'DELETE') { await deleteUser(env, target); return { ok: true }; }
    }
    const fm = /^\/api\/admin\/users\/(\d+)\/features$/.exec(p);
    if (fm && M === 'POST') {
      const body = await readJson(req); const next: Record<string, boolean> = {};
      for (const k of FEATURE_KEYS) if (body.features && body.features[k] === true) next[k] = true;
      await env.DB.prepare('UPDATE users SET features = ? WHERE id = ?').bind(JSON.stringify(next), +fm[1]).run();
      return { ok: true, features: next };
    }
  }

  if (p === '/api/devices' && M === 'GET') {
    const rows = await env.DB.prepare('SELECT id, name, created_at, last_seen FROM devices WHERE user_id = ? ORDER BY created_at').bind(uid).all();
    return { devices: (rows.results || []).map((r: any) => ({ id: r.id, name: r.name, createdAt: r.created_at, lastSeen: r.last_seen, self: r.id === a.deviceId })) };
  }
  const delDev = /^\/api\/devices\/([A-Za-z0-9_-]+)$/.exec(p);
  if (delDev && M === 'DELETE') {
    if (delDev[1] === a.deviceId) throw new HttpError(400, 'Dieses Gerät kann sich nicht selbst entfernen.');
    await env.DB.prepare('DELETE FROM devices WHERE id = ? AND user_id = ?').bind(delDev[1], uid).run();
    await env.DB.prepare('DELETE FROM push_subs WHERE device_id = ? AND user_id = ?').bind(delDev[1], uid).run();
    return { ok: true };
  }

  // Sync: Änderungen hochladen und alles Neue seit cursor zurückgeben
  if (p === '/api/sync' && M === 'POST') {
    const body = await readJson(req);
    const changes: Change[] = Array.isArray(body.changes) ? body.changes : [];
    if (changes.length > 5000) throw new HttpError(413, 'Zu viele Änderungen auf einmal');
    const bad = changes.find(c => !validChange(c));
    if (bad) throw new HttpError(400, 'Ungültiger Datensatz: ' + String(bad && (bad as any).kind) + '/' + String(bad && (bad as any).key));
    // Auftrag 18: nach einem Einspielen überschreibt ein Gerät mit alter App-Version Plan und Profil nicht mehr
    if (changes.length) {
      const g = gateChanges(changes, await getMeta(env, uid, 'min_client_version'), String(req.headers.get('X-App-Release') || ''));
      for (const c of g.dropped) await touchRecord(env, uid, c.kind, c.key);
      changes.splice(0, changes.length, ...g.keep);
    }
    // Auftrag 22: gleichzeitige Änderungen (iPhone und PC, offline, Import während der Eingabe) feldweise zusammenführen statt eine zu verwerfen
    if (changes.length) await mergeConcurrent(env, uid, changes);
    if (changes.length) {
      await putRecords(env, uid, changes);
      // Neue Daten (Einheit, Nachtwerte, Notiz, Essen …) stoßen den Coach an, ohne die Antwort aufzuhalten
      const job = onRecordsChanged(env, uid, changes, 'app');
      if (ctx && ctx.waitUntil) ctx.waitUntil(job); else await job;
    }
    const since = Number.isFinite(body.since) ? body.since : 0;
    const out: any = await changesSince(env, uid, since, 2000);
    out.time = Date.now();
    out.accepted = changes.length;
    out.intervals = { configured: !!(await intervalsCreds(env, uid)), last: await getMeta(env, uid, 'intervals_last') };
    return out;
  }

  if (p === '/api/backups' && M === 'GET') {
    const rows = await env.DB.prepare('SELECT day, created_at, length(data) AS size FROM backups WHERE user_id = ? ORDER BY day DESC').bind(uid).all();
    return { backups: (rows.results || []).map((r: any) => ({ day: r.day, createdAt: r.created_at, size: r.size })) };
  }
  if (p === '/api/backups/now' && M === 'POST') return await dailyBackup(env, uid);
  const bk = /^\/api\/backups\/(\d{4}-\d{2}-\d{2})$/.exec(p);
  if (bk && M === 'GET') {
    const row = await env.DB.prepare('SELECT day, data FROM backups WHERE user_id = ? AND day = ?').bind(uid, bk[1]).first();
    if (!row) throw new HttpError(404, 'Kein Backup für diesen Tag');
    return { day: row.day, records: JSON.parse(row.data) };
  }

  // intervals.icu
  if (p === '/api/intervals/import' && M === 'POST') {
    const st = await runImport(env, uid, { days: 14 });
    return Object.assign({ configured: !!(await intervalsCreds(env, uid)) }, st);
  }
  if (p === '/api/intervals/status' && M === 'GET') {
    return { configured: !!(await intervalsCreds(env, uid)), last: await getMeta(env, uid, 'intervals_last') };
  }

  // Push-Abo dieses Geräts speichern / löschen / testen
  if (p === '/api/push/subscribe' && M === 'POST') {
    const body = await readJson(req);
    const s = body.subscription || {};
    const keys = s.keys || {};
    const okEndpoint = /^https:\/\//.test(s.endpoint || '') || (env.ALLOW_TEST_ROUTES === '1' && /^http:\/\/127\.0\.0\.1:/.test(s.endpoint || ''));
    if (!okEndpoint || !keys.p256dh || !keys.auth) throw new HttpError(400, 'Ungültiges Abo');
    // Gleiche Anmeldung schon gespeichert: Stand (letzte Zustellung) behalten – die App bestätigt sie bei jedem Start
    const same = await env.DB.prepare('SELECT id FROM push_subs WHERE device_id = ? AND endpoint = ? AND p256dh = ? AND auth = ? AND user_id = ?').bind(a.deviceId, s.endpoint, keys.p256dh, keys.auth, uid).first();
    if (!same) {
      await env.DB.prepare('DELETE FROM push_subs WHERE device_id = ? OR endpoint = ?').bind(a.deviceId, s.endpoint).run();
      await env.DB.prepare('INSERT INTO push_subs (id, device_id, endpoint, p256dh, auth, created_at, user_id) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .bind('sub-' + crypto.randomUUID(), a.deviceId, s.endpoint, keys.p256dh, keys.auth, Date.now(), uid).run();
    }
    // Auftrag 31: alte Anmeldungen dieses Kontos von Geräten, die es nicht mehr gibt (z. B. iPhone neu verbunden), entfernen
    await env.DB.prepare('DELETE FROM push_subs WHERE user_id = ? AND device_id NOT IN (SELECT id FROM devices WHERE user_id = ?)').bind(uid, uid).run();
    await env.DB.prepare('DELETE FROM push_gone WHERE user_id = ? AND device_id = ?').bind(uid, a.deviceId).run();
    return { ok: true, renewed: !same };
  }
  if (p === '/api/push/unsubscribe' && M === 'POST') {
    await env.DB.prepare('DELETE FROM push_subs WHERE device_id = ?').bind(a.deviceId).run();
    return { ok: true };
  }
  /* Auftrag 31: ehrlicher Stand dieses Geräts – angemeldet? letzte Antwort des Push-Dienstes? abgelaufen? (endTail: Ende der Adresse,
     damit die App erkennt, ob der Server noch ihre aktuelle Anmeldung hat) */
  if (p === '/api/push/status' && M === 'GET') {
    const me: any = await env.DB.prepare('SELECT endpoint, last_status, last_at, last_ok_at, fails, last_error, created_at FROM push_subs WHERE device_id = ? AND user_id = ?').bind(a.deviceId, uid).first();
    const all = await env.DB.prepare('SELECT COUNT(*) AS n FROM push_subs WHERE user_id = ?').bind(uid).first();
    const gone: any = me ? null : await env.DB.prepare('SELECT at, status, reason, end_tail FROM push_gone WHERE user_id = ? AND device_id = ?').bind(uid, a.deviceId).first();
    const recv: any = await env.DB.prepare('SELECT MAX(received_at) AS at FROM push_deliveries WHERE user_id = ? AND device_id = ?').bind(uid, a.deviceId).first();
    return { configured: !!env.VAPID_PRIVATE_JWK, thisDevice: !!me, devices: (all && all.n) || 0,
      ...(me ? { endTail: String(me.endpoint).slice(-24), since: me.created_at, lastStatus: me.last_status, lastAt: me.last_at, lastOkAt: me.last_ok_at, fails: me.fails || 0, lastError: me.last_error || null } : {}),
      lastReceivedAt: (recv && recv.at) || null,
      ...(gone ? { expired: { at: gone.at, status: gone.status, reason: gone.reason || null, endTail: gone.end_tail || null } } : {}) };
  }
  if (p === '/api/push/test' && M === 'POST') {
    if (!env.VAPID_PRIVATE_JWK) throw new HttpError(503, 'Mitteilungen sind gerade nicht verfügbar.');
    // Auftrag 33: eigene Kennung je Test – die App wartet damit bis zu 30 s auf die Bestätigung „auf dem Gerät angekommen“
    const mid = newMid('test'), day = berlinDate(Date.now());
    await env.DB.prepare('INSERT OR IGNORE INTO push_log (user_id, key, day, type, sent_at, delivered, mid) VALUES (?, ?, ?, ?, ?, NULL, ?)').bind(uid, mid, day, 'test', Date.now(), mid).run();
    const r = await deliverAll(env, uid, { title: BRAND.name, body: 'Test: Mitteilungen kommen an. 💪', url: './?go=heute', tag: 'test' }, { mid, day, type: 'test', urgency: 'high', ttl: 600 });
    await env.DB.prepare('UPDATE push_log SET delivered = ? WHERE user_id = ? AND day = ? AND key = ?').bind(r.delivered, uid, day, mid).run();
    const names: any = await env.DB.prepare('SELECT id, name FROM devices WHERE user_id = ?').bind(uid).all();
    const nm = new Map(((names.results || []) as any[]).map(x => [x.id, x.name]));
    return { mid, delivered: r.delivered, results: r.results.map(x => ({ device: nm.get(x.deviceId) || 'Gerät', thisDevice: x.deviceId === a.deviceId, ok: x.ok, status: x.status, reason: x.reason, gone: x.gone })) };
  }

  /* Auftrag 33: Stand einer Mitteilung je Gerät (gesendet / angenommen / angekommen) – für den Test-Knopf */
  if (p === '/api/push/receipt' && M === 'GET') {
    const mid = String(url.searchParams.get('mid') || '').slice(0, 80);
    const rows: any = await env.DB.prepare('SELECT d.device_id, v.name, d.sent_at, d.status, d.accepted, d.reason, d.received_at FROM push_deliveries d LEFT JOIN devices v ON v.id = d.device_id WHERE d.user_id = ? AND d.mid = ?').bind(uid, mid).all();
    return { mid, devices: ((rows.results || []) as any[]).map(x => ({ device: x.name || 'Gerät', thisDevice: x.device_id === a.deviceId, sentAt: x.sent_at, status: x.status, accepted: !!x.accepted, reason: x.reason || null, receivedAt: x.received_at || null })) };
  }
  /* Auftrag 33: Mitteilungen der letzten 7 Tage (nur Art und Zeit, keine Inhalte) mit Stand je Gerät – für die Seite „Mitteilungen“ */
  if (p === '/api/push/log' && M === 'GET') {
    const since = berlinDate(Date.now() - 7 * 86400000);
    const log: any = await env.DB.prepare('SELECT key, day, type, sent_at, delivered, mid, skipped FROM push_log WHERE user_id = ? AND day >= ? ORDER BY sent_at DESC LIMIT 40').bind(uid, since).all();
    const del: any = await env.DB.prepare('SELECT d.mid, d.device_id, v.name, d.status, d.accepted, d.received_at FROM push_deliveries d LEFT JOIN devices v ON v.id = d.device_id WHERE d.user_id = ? AND d.day >= ?').bind(uid, since).all();
    const by = new Map<string, any[]>();
    for (const x of (del.results || []) as any[]) { const l = by.get(x.mid) || []; l.push({ device: x.name || 'Gerät', thisDevice: x.device_id === a.deviceId, status: x.status, accepted: !!x.accepted, receivedAt: x.received_at || null }); by.set(x.mid, l); }
    return { items: ((log.results || []) as any[]).map(x => ({ mid: x.mid || null, day: x.day, type: x.type, sentAt: x.sent_at, skipped: x.skipped || null, delivered: x.delivered, devices: (x.mid && by.get(x.mid)) || [] })) };
  }
  // Nur für lokale Tests: Zeitstempel eines Geräts setzen (lange nicht gesehen, später angelegt)
  if (p === '/api/test/device' && M === 'POST' && env.ALLOW_TEST_ROUTES === '1') {
    const body = await readJson(req);
    if (body.createdAt != null) await env.DB.prepare('UPDATE devices SET created_at = ? WHERE id = ? AND user_id = ?').bind(+body.createdAt, String(body.deviceId), uid).run();
    if (body.lastSeen != null) await env.DB.prepare('UPDATE devices SET last_seen = ? WHERE id = ? AND user_id = ?').bind(+body.lastSeen, String(body.deviceId), uid).run();
    return { ok: true };
  }
  // Nur für lokale Tests: einen 5-Minuten-Lauf zu einer bestimmten Uhrzeit simulieren
  if (p === '/api/test/tick' && M === 'POST' && env.ALLOW_TEST_ROUTES === '1') {
    const body = await readJson(req);
    return await everyFive(env, { date: body.date, hour: body.hour, minute: body.minute, dow: body.dow }, [uid]);
  }

  // Plan-Anpassungen von Hand auslösen
  if (p === '/api/coach/daily' && M === 'POST') return await runDaily(env, uid, { force: true });
  if (p === '/api/coach/analysis' && M === 'POST') return await runAnalysis(env, uid, 'view');
  if (p === '/api/coach/weekly' && M === 'POST') {
    const body = await readJson(req);
    return await runWeekly(env, uid, { force: true, date: /^\d{4}-\d{2}-\d{2}$/.test(body.date || '') ? body.date : undefined });
  }

  const extra = await extraRoutes(req, env, url, p, a, ctx);
  if (extra !== undefined) return extra;

  throw new HttpError(404, 'Unbekannte Adresse');
}

/* Alle 5 Minuten, für jeden Nutzer. Abruf und Anpassungen alle 30 Minuten zwischen 6 und 23 Uhr deutscher Zeit,
   Mitteilungen bei jedem Lauf. */
/* Auftrag 43: einfache Anfrage-Grenze je Nutzer und Minute (gleitend je Minute). Die App selbst bleibt weit darunter. */
export const USER_RATE_PER_MIN = 600;
const RATE = new Map<number, { start: number; n: number }>();
export function allowRequest(uid: number, now: number, max = USER_RATE_PER_MIN): boolean {
  const r = RATE.get(uid);
  if (!r || now - r.start >= 60000) { RATE.set(uid, { start: now, n: 1 }); if (RATE.size > 5000) RATE.clear(); return true; }
  r.n++;
  return r.n <= max;
}
export async function everyFive(env: Env, b0?: any, onlyUsers?: number[]) {
  const users = onlyUsers || await activeUsers(env);
  const out: any = {};
  // Auftrag 22: je Nutzer in seiner Zeitzone (Morgen-Anpassung, Sonntagsplanung, Mitteilungen, „heute“)
  for (const uid of users) await withTz(await userTz(env, uid), async () => {
    const b = b0 || berlinParts();
    let L: any = null;
    // Auftrag 21: halbstündliche Arbeit je Nutzer auf die sechs 5-Minuten-Läufe verteilt (gleiche Häufigkeit, ein Sechstel der Last pro Lauf)
    const slot = Math.floor((b.minute % 30) / 5);
    if (b.hour >= 6 && b.hour <= 23 && (onlyUsers ? b.minute % 30 < 5 : slot === uid % 6)) {
      if (await intervalsCreds(env, uid)) { try { await runImport(env, uid); } catch (e) { await logError(env, 'server', (e as Error).message, 'intervals', { uid }); } }
      let daily: any = null;
      // Morgens nach dem Abruf: Tagesampel → Plan anpassen (einmal pro Tag)
      try { daily = await runDaily(env, uid); } catch (e) { await logError(env, 'server', (e as Error).message, 'daily', { uid }); }
      // Sonntag ab 18 Uhr: nächste Woche planen (einmal)
      if (b.dow === 0 && b.hour >= 18) { try { await runWeekly(env, uid); } catch (e) { await logError(env, 'server', (e as Error).message, 'weekly', { uid }); } }
      // Neue Einheit aus irgendeiner Quelle (Uhr, intervals.icu, Dropbox, Kurzbefehl): Analyse-Coach, auch wenn die App zu ist
      let fresh = true;
      try { const last = await getMeta(env, uid, 'analysis_last'); const sig = await dataSignature(env, uid); fresh = !last || last.sig !== sig; if (fresh) await runAnalysis(env, uid, 'activity'); } catch (e) { await logError(env, 'server', (e as Error).message, 'analysis', { uid }); }
      // Auftrag 21: Hinweise nach dem Abruf nur bei neuen Daten, nach dem Morgenlauf oder einmal am Morgen (sonst alle Daten jedes Nutzers alle 30 min lesen)
      if (env.VAPID_PRIVATE_JWK && (fresh || (daily && !daily.skipped) || (b.hour === 7 && b.minute < 30))) {
        try {
          L = await loadState(env, uid);
          if (L.plan) {
            await queueAfterImport(env, uid, L, b.date);
            if (daily && daily.adjustments) await queueAdjustments(env, uid, daily.adjustments, b.date);
            await queueAchievements(env, uid, await checkAchievements(env, uid, L, b.date));
          }
        } catch (e) { await logError(env, 'server', (e as Error).message, 'warnings', { uid }); }
      }
    }
    try { out[uid] = await notifyTick(env, uid, { berlin: b, state: L }); } catch (e) { out[uid] = { error: (e as Error).message }; }
  });
  try { await scheduledExtras(env, b0 || berlinParts(), users); } catch (e) { await logError(env, 'server', (e as Error).message, 'extras'); }
  // Auftrag 46: Hinweis an Nutzer mit abgelaufener Verbindung (höchstens einmal am Tag) und Nachricht an den Betreiber
  if (!onlyUsers) { try { const ob = b0 || berlinParts(); await reauthReminders(env, ob); await operatorTick(env, ob); } catch (e) { await logError(env, 'server', (e as Error).message, 'operator'); } }
  // Tests mit einem Nutzer erwarten das Ergebnis direkt
  return users.length === 1 ? out[users[0]] : out;
}

export default {
  async fetch(req: Request, env: Env, ctx: any): Promise<Response> {
    const cors = corsHeaders(req, env);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    const url = new URL(req.url);
    try {
      // Auftrag 22: Zeitzone des Geräts (App schickt sie mit), sonst Europe/Berlin
      setWatchMapOn(await watchMapFlag(env)); // Auftrag 50: Schalter Uhr-Zuordnung
      const out = await withTz(req.headers.get('X-Time-Zone'), () => route(req, env, url, ctx));
      if (out instanceof Response) { cors && Object.entries(cors).forEach(([k, v]) => out.headers.set(k, v)); return out; }
      return json(out, 200, cors);
    } catch (e: any) {
      const status = e instanceof HttpError ? e.status : 500;
      // Keine Datensätze oder Schlüssel loggen, nur die Meldung
      if (status === 500) { console.error('Fehler:', scrub(e && e.message)); await logError(env, 'server', e && e.message, req.method + ' ' + url.pathname); }
      return json({ error: status === 500 ? 'Da ist etwas schiefgelaufen. Bitte gleich noch einmal versuchen.' : e.message }, status, cors);
    }
  },
  async scheduled(event: any, env: Env, ctx: any) {
    // Nur ein Zeitplan nötig (kostenlos sind 5 pro Konto): der 5-Minuten-Lauf um 02:00 UTC macht auch das nächtliche Backup.
    // Der frühere eigene Zeitplan „0 2 * * *“ funktioniert weiter.
    const t = new Date(event.scheduledTime || Date.now());
    setWatchMapOn(await watchMapFlag(env)); // Auftrag 50: Schalter Uhr-Zuordnung
    if (event.cron === '0 2 * * *') { ctx.waitUntil(nightly(env)); return; }
    if (t.getUTCHours() === 2 && t.getUTCMinutes() < 5) ctx.waitUntil(nightly(env));
    ctx.waitUntil(everyFive(env));
  }
};
