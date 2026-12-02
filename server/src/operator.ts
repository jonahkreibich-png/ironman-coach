/* Auftrag 46, Punkt 9: Nachricht an den Betreiber. Neu nötig, weil bisher nur eine Liste zum Nachsehen da war (Fehler, Daten-Check) und nichts
   von selbst meldete. Nutzt die vorhandenen Quellen (error_log, connections, push_subs, wai_usage, user_meta) – keine neue Tabelle.
   Höchstens eine Sammel-Nachricht pro Tag (ab 9 Uhr), Dringendes sofort, je Art einmal am Tag und nie nachts.
   Im Text stehen nur Art und Anzahl der Betroffenen: keine Namen, keine Meldungstexte, keine Gesundheitsdaten. */
import { type Env, getMeta, setMeta } from './store';
import { errorKey, errorLabel, operatorHint, notifyAdmins } from './feedback';
import { waiBudget } from './wai';

export interface OpIssue { key: string; kind: 'errors' | 'connection' | 'datacheck' | 'push' | 'schedule' | 'ai'; text: string; urgent: boolean; users: number }
const H = 3600000, D = 24 * H;
const SYS = 0;                                   // user_meta ohne Nutzerbezug
const users = (n: number) => (n === 1 ? '1 Nutzer' : `${n} Nutzer`);
const NAME: Record<string, string> = { oura: 'Oura', dropbox: 'Dropbox', whoop: 'WHOOP', polar: 'Polar', withings: 'Withings', intervals: 'intervals.icu' };

/** Lebenszeichen der geplanten Abläufe; merkt sich eine Lücke (ausgefallene Läufe) */
export async function beat(env: Env, what: 'five' | 'nightly', now = Date.now()): Promise<void> {
  const b = (await getMeta(env, SYS, 'op_beat')) || {};
  const gap = what === 'five' && b.five && now - b.five > 45 * 60000 ? { at: now, min: Math.round((now - b.five) / 60000) } : b.gap;
  await setMeta(env, SYS, 'op_beat', { ...b, since: b.since || now, [what]: now, ...(gap ? { gap } : {}) });
}
export async function operatorIssues(env: Env, now = Date.now()): Promise<OpIssue[]> {
  const out: OpIssue[] = [];
  const rows: any = await env.DB.prepare('SELECT user_id, msg, place, source, at FROM error_log WHERE at > ? ORDER BY id DESC LIMIT 5000').bind(now - 14 * D).all();
  const g = new Map<string, { label: string; new24: number; before: number; users: Set<any>; dc: boolean }>();
  for (const r of (rows.results || []) as any[]) {
    // Störungen einer Verbindung stehen unten als eigener Punkt
    if (/^(sync|refresh)-/.test(String(r.place)) && !operatorHint(r.place, r.msg)) continue;
    const dc = String(r.place || '').startsWith('datacheck:'); const key = errorKey(r.place, r.msg);
    const x = g.get(key) || { label: errorLabel(r.place), new24: 0, before: 0, users: new Set(), dc }; g.set(key, x);
    if (r.at > now - D) { x.new24++; if (r.user_id != null) x.users.add(r.user_id); } else x.before++;
  }
  const fresh = [...g.entries()].filter(([, x]) => !x.dc && x.new24 && !x.before), more = [...g.entries()].filter(([, x]) => !x.dc && x.before && x.new24 >= 10 && x.new24 > 3 * (x.before / 13));
  const cnt = (l: [string, any][]) => new Set(l.flatMap(([, x]) => [...x.users])).size;
  if (fresh.length) out.push({ key: 'err-new:' + fresh.map(x => x[0]).sort().join('|').slice(0, 200), kind: 'errors', text: `${fresh.length === 1 ? 'Neue Fehlerart' : fresh.length + ' neue Fehlerarten'} (${users(cnt(fresh))})`, urgent: false, users: cnt(fresh) });
  if (more.length) out.push({ key: 'err-more:' + more.map(x => x[0]).sort().join('|').slice(0, 200), kind: 'errors', text: `Fehler nehmen stark zu (${more.reduce((a, [, x]) => a + x.new24, 0)} in 24 h, ${users(cnt(more))})`, urgent: more.some(([, x]) => x.new24 >= 50), users: cnt(more) });
  const dc = [...g.entries()].filter(([, x]) => x.dc && x.new24);
  if (dc.length) out.push({ key: 'datacheck', kind: 'datacheck', text: `Daten-Check rot (${users(cnt(dc))})`, urgent: false, users: cnt(dc) });
  const con: any = await env.DB.prepare("SELECT user_id, provider, status, last_ok_at, created_at FROM connections WHERE status IN ('reauth', 'error')").all();
  for (const st of ['reauth', 'error']) {
    const l = ((con.results || []) as any[]).filter(c => c.status === st && (st === 'reauth' || (c.last_ok_at || c.created_at) < now - 2 * D));
    for (const p of [...new Set(l.map(c => c.provider))]) { const n = new Set(l.filter(c => c.provider === p).map(c => c.user_id)).size; out.push({ key: `con-${st}-${p}`, kind: 'connection', text: `${NAME[p] || p}: ${st === 'reauth' ? 'neu verbinden nötig' : 'länger als 2 Tage gestört'} (${users(n)})`, urgent: false, users: n }); }
  }
  const push: any = await env.DB.prepare('SELECT COUNT(DISTINCT user_id) AS n FROM push_subs WHERE COALESCE(fails, 0) >= 3').first();
  if (push && push.n) out.push({ key: 'push', kind: 'push', text: `Mitteilungen kommen mehrfach nicht an (${users(push.n)})`, urgent: false, users: push.n });
  const b = (await getMeta(env, SYS, 'op_beat')) || {};
  if (b.gap && now - b.gap.at < D) out.push({ key: 'sched-gap-' + b.gap.at, kind: 'schedule', text: `Hintergrund-Ablauf war ${b.gap.min >= 120 ? Math.round(b.gap.min / 60) + ' h' : b.gap.min + ' min'} ausgefallen`, urgent: true, users: 0 });
  if (b.since && now - (b.nightly || b.since) > 27 * H) out.push({ key: 'sched-night', kind: 'schedule', text: 'Nächtlicher Ablauf (Sicherung, Daten-Check) ist ausgefallen', urgent: true, users: 0 });
  const ai = await waiBudget(env).catch(() => null);
  if (ai && ai.budget && ai.used >= ai.budget * 0.85) out.push({ key: 'ai', kind: 'ai', text: `KI-Kontingent heute zu ${Math.round(ai.used / ai.budget * 100)} % verbraucht`, urgent: true, users: 0 });
  return out;
}
/** Nach jedem 5-Minuten-Lauf: Dringendes sofort, der Rest gesammelt einmal am Tag. b = Ortszeit des Betreibers */
export async function operatorTick(env: Env, b: { date: string; hour: number; minute: number }, now = Date.now()): Promise<{ sent: string[] }> {
  await beat(env, 'five', now);
  if (b.hour < 7 || b.hour >= 22 || b.minute % 15 >= 5) return { sent: [] };
  const log = (await getMeta(env, SYS, 'op_sent')) || {}; const today = log.day === b.date ? log : { day: b.date, digest: false, urgent: [] as string[], prev: log.digestKeys || log.prev || [] };
  const list = await operatorIssues(env, now); const sent: string[] = [];
  const send = async (items: OpIssue[], tag: string) => { await notifyAdmins(env, { title: items.length === 1 ? 'Stamio: 1 Punkt prüfen' : `Stamio: ${items.length} Punkte prüfen`, body: items.map(i => i.text).join(' · ').slice(0, 300), url: './?go=mehr&open=feedback', tag }); sent.push(...items.map(i => i.key)); };
  const urgent = list.filter(i => i.urgent && !today.urgent.includes(i.kind + ':' + i.key));
  if (urgent.length) { today.urgent = [...today.urgent, ...urgent.map(i => i.kind + ':' + i.key)]; await setMeta(env, SYS, 'op_sent', today); await send(urgent, 'op-urgent'); }
  if (!today.digest && b.hour >= 9) {
    // schon gestern Gemeldetes nicht jeden Tag wiederholen (steht weiter in der Liste), nur wenn etwas Neues dazukommt
    const rest = list.filter(i => !i.urgent); const isNew = rest.some(i => !(today.prev || []).includes(i.key));
    if (rest.length && isNew) { today.digest = true; today.digestKeys = rest.map(i => i.key); await setMeta(env, SYS, 'op_sent', today); await send(rest, 'op-digest'); }
  }
  return { sent };
}
