/* Auftrag 51, Schritt 5: Coach-Nachrichten der echten Nutzer prüfen (Kopie, nur lesen).
   vorher = gespeicherter Text, nachher = was die App heute zeigt (gleicher Weg wie web/src/data.ts coachText: Prüfung gegen die
   aktuellen Daten, plainText, dann Kernaussage per splitMsg). Prüfer: textIssues (Text-Regeln A46), Zahlen gegen die Daten
   (checkValueClaims), Behauptungen ohne Grundlage (unsupportedClaims), interne Wörter (internalLeaks), Länge der Kernaussage,
   gleicher Text innerhalb von 7 Tagen, Mitteilungen (push_log: Uhrzeit nur mit Trainingszeit, nichts doppelt).
   Aufruf: npx vite-node scripts/coach-pruefung.ts <kopie.sqlite> [JJJJ-MM-TT] [--tage 30] [--json datei] */
import fs from 'node:fs';
// @ts-ignore reines JS
import { D1Shim } from '../server/test/d1-shim.mjs';
import { loadState, engineCtx } from '../server/src/coach';
import { withTz, userTz } from '../server/src/tz';
import { withWeeks } from '../shared/coach/review';
import { verifyCoachText, valueFacts, claimFacts, checkValueClaims, unsupportedClaims, internalLeaks } from '../shared/coach/claims';
import { valueStories } from '../shared/coach/analysis';
import { textIssues, plainText, splitMsg, shortTitle, cardTitle } from '../shared/texttidy';
import { localDate } from '../shared/tz';
import * as C from '../shared/core';
import { converse } from '../shared/coach/dialog';

const AUTO = ['briefing', 'session', 'adjust', 'week', 'warning', 'info'];
const norm = (s: string) => String(s || '').toLowerCase().replace(/\d+/g, '#').replace(/\s+/g, ' ').trim();
// Gruß am Anfang („Guten Morgen!“, „Moin Jonah!“) ist kein Satz der Kernaussage
const GREET = /^(?:Guten Morgen|Morgen|Moin|Hey|Hallo|Hi|Servus)\b[^.!?]{0,30}[!.,]\s*/;
const sentences = (s: string) => String(s || '').replace(GREET, '').split(/(?<=[.!?])\s+(?=[A-ZÄÖÜ„])/).filter(x => x.trim().length > 2).length;

// freie Chat-Fragen: die echten Fragen der letzten Tage noch einmal an den Coach (ohne KI), Antwort durch dieselben Prüfer
export interface ChatCheck { uid: number; date: string; frage: string; antwort: string; intent: string; befunde: string[] }
export interface MsgCheck { uid: number; id: string; date: string; kind: string; from: string; vorher: string[]; nachher: string[]; alt: string; neu: string }
export async function coachPruefung(file: string | any, today = localDate(), days = 30) {
  const shim = typeof file === 'string' ? new D1Shim(file) : file; const env: any = { DB: shim }; // Datei (Kopie) oder Test-Datenbank
  const ids = (shim.db.prepare('SELECT DISTINCT user_id AS id FROM records WHERE deleted = 0 ORDER BY user_id').all() as any[]).map(r => r.id);
  const from = C.addDays(today, -days); const out: MsgCheck[] = []; const push: any[] = []; const chat: ChatCheck[] = [];
  for (const uid of ids) await withTz(await userTz(env, uid), async () => {
    const L: any = await loadState(env, uid); if (!L || !L.plan) return;
    const ctx = withWeeks(engineCtx(L, today) as any) as any; const sex = (ctx.profile || {}).sex;
    const values = valueFacts(ctx, 60); const stories = valueStories(ctx, today); const claims = new Map<string, any>();
    const msgs = (Object.values(L.state.coachMsgs || {}) as any[]).filter(m => m && m.from !== 'user' && m.text && !m.deleted && (m.date || '') >= from && (m.date || '') <= today)
      .sort((a, b) => (a.at || 0) - (b.at || 0));
    const asked = (Object.values(L.state.coachMsgs || {}) as any[]).filter(m => m && m.from === 'user' && m.text && !m.deleted && (m.date || '') >= from && (m.date || '') <= today);
    for (const q of asked) {
      let r: any; try { r = converse(ctx, {} as any, q.text).reply; } catch (e: any) { chat.push({ uid, date: q.date, frage: q.text, antwort: '', intent: 'fehler', befunde: ['Absturz: ' + String(e && e.message || e).slice(0, 80)] }); continue; }
      const a = plainText(String(r.text || ''), sex); const f: string[] = [];
      f.push(...textIssues(a, { sex }));
      const v = checkValueClaims(a, values, today); if (v.corrected.length || v.dropped.length) f.push(`Zahl passt nicht zu den Daten: ${[...v.corrected, ...v.dropped].join('; ').slice(0, 120)}`);
      const cf0 = claimFacts(ctx, today); const u = unsupportedClaims(a, cf0); if (u.length) f.push(`ohne Grundlage: ${u.join('; ').slice(0, 120)}`);
      const l = internalLeaks(a); if (l.length) f.push(`intern: ${l.join('; ').slice(0, 80)}`);
      chat.push({ uid, date: q.date, frage: q.text, antwort: a, intent: String(r.intent || ''), befunde: f });
    }
    const seen: { date: string; n: string }[] = [];
    for (const m of msgs) {
      const ref = /^\d{4}-\d{2}-\d{2}$/.test(m.date || '') ? m.date : today;
      let cf = claims.get(ref); if (!cf) { cf = claimFacts(ctx, ref); claims.set(ref, cf); }
      const check = (text: string, shown: boolean) => {
        const f: string[] = [];
        const lead = AUTO.includes(m.kind) ? splitMsg(text).lead : text;
        f.push(...textIssues(lead, { title: shown ? cardTitle(m.title || '') : shortTitle(m.title || ''), sex, card: true }));
        if (AUTO.includes(m.kind) && sentences(lead) > 3) f.push(`Kernaussage zu lang (${sentences(lead)} Sätze)`);
        const v = checkValueClaims(text, values, ref); if (v.corrected.length || v.dropped.length) f.push(`Zahl passt nicht zu den Daten: ${[...v.corrected, ...v.dropped].join('; ').slice(0, 120)}`);
        const u = unsupportedClaims(text, cf); if (u.length) f.push(`ohne Grundlage: ${u.join('; ').slice(0, 120)}`);
        const l = internalLeaks(text); if (l.length) f.push(`intern: ${l.join('; ').slice(0, 80)}`);
        if (!shown) return f;
        return f;
      };
      const neu = plainText(verifyCoachText(m.text, ctx, ref, { values, claims: cf, stories }), sex);
      const n = norm(neu); const dup = seen.find(s => s.n === n && s.date !== m.date && C.addDays(s.date, 7) > (m.date || today));
      const nachher = check(neu, true); if (dup && AUTO.includes(m.kind)) nachher.push(`gleicher Text wie am ${dup.date}`);
      seen.push({ date: m.date, n });
      out.push({ uid, id: m.id, date: m.date, kind: m.kind, from: m.from, vorher: check(m.text, false), nachher, alt: m.text, neu });
    }
  });
  // Mitteilungen (push_log): gleicher Text innerhalb von 7 Tagen, Uhrzeit im Text
  try {
    const cols = (shim.db.prepare('PRAGMA table_info(push_log)').all() as any[]).map(c => c.name);
    const rows = shim.db.prepare('SELECT * FROM push_log ORDER BY ' + (cols.includes('sent_at') ? 'sent_at' : 'rowid')).all() as any[];
    for (const r of rows) push.push(r);
  } catch (e) { /* ohne Mitteilungen */ }
  return { msgs: out, push, chat };
}

if (process.argv.some(a => /\.(sqlite|sql)$/.test(a))) {
  const file = process.argv.find(a => /\.(sqlite|sql)$/.test(a))!; const day = process.argv.find(a => /^\d{4}-\d{2}-\d{2}$/.test(a));
  const arg = (k: string, d: string) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
  coachPruefung(file, day || localDate(), +arg('tage', '30')).then(r => {
    const n = r.msgs.length, okV = r.msgs.filter(m => !m.vorher.length).length, okN = r.msgs.filter(m => !m.nachher.length).length;
    console.log(`Coach-Nachrichten ${n}: vorher ${okV} ok (${Math.round(okV / n * 1000) / 10} %), nachher ${okN} ok (${Math.round(okN / n * 1000) / 10} %)`);
    const cnt = (k: 'vorher' | 'nachher') => { const c: Record<string, number> = {}; for (const m of r.msgs) for (const f of m[k]) { const key = f.replace(/:.*$/, '').replace(/\(.*\)/, '').trim(); c[key] = (c[key] || 0) + 1; } return c; };
    console.log('vorher:', cnt('vorher')); console.log('nachher:', cnt('nachher'));
    for (const m of r.msgs.filter(m => m.nachher.length).slice(0, 30)) console.log(`- Nutzer ${m.uid} ${m.date} ${m.kind}: ${m.nachher.join(' | ')}\n    ${m.neu.replace(/\s+/g, ' ').slice(0, 220)}`);
    const cOk = r.chat.filter(c => !c.befunde.length).length;
    console.log(`Chat-Fragen ${r.chat.length}: ${cOk} ok${r.chat.length ? ` (${Math.round(cOk / r.chat.length * 1000) / 10} %)` : ''}`);
    for (const c of r.chat.filter(c => c.befunde.length)) console.log(`- Nutzer ${c.uid} ${c.date} [${c.intent}] „${c.frage.slice(0, 80)}“: ${c.befunde.join(' | ')}\n    ${c.antwort.replace(/\s+/g, ' ').slice(0, 220)}`);
    console.log('Mitteilungen im Protokoll:', r.push.length, r.push[0] ? Object.keys(r.push[0]).join(',') : '');
    const j = arg('json', ''); if (j) fs.writeFileSync(j, JSON.stringify(r, null, 1));
  }).catch(e => { console.error(e); process.exit(1); });
}
