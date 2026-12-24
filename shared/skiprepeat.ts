/* Auftrag 53, Punkt 2: wiederholt Ausgelassenes erkennen und EINMAL fragen (Vorschau, Rückgängig in der App).
   Neu, weil es bisher nur die 14-Tage-Quote im Coach gab („Viele Einheiten ausgelassen“) – ohne zu sehen, dass immer dieselbe
   Einheit am selben Wochentag ausfällt, und ohne Vorschlag. Genutzt wird, was es gibt:
   - fester Wochenaufbau (profile.weekPattern): Tag ändern, kürzer oder streichen → Neuplanung wie bei jeder Profil-Änderung
   - ohne festen Wochenaufbau: Änderungen über applyAdjustments (verschieben, kürzer, streichen) für die kommenden Wochen
   - feste Termine (Teamsport): Saison-Pause in shared/teamseason.ts (breaks), wie bei der Winterpausen-Frage
   Was als „ausgelassen“ zählt: vom Nutzer als ausgelassen markiert (nicht: krank, ohne Eintrag). */
import * as C from './core';
import { teamsOf, normTeam, teamOffReason, fmtDayMonth, isTeamGame, teamBreakWeek, BREAK_SHARE } from './teamseason';
import { shortTitle } from './texttidy';

export type SkipKey = 'move' | 'short' | 'drop' | 'keep' | 'break' | 'other' | 'fill';
export interface SkipOption { key: SkipKey; label: string; preview: string[]; go?: string }
export interface SkipAsk { kind: 'slot' | 'team' | 'pause'; sig: string; title: string; text: string; options: SkipOption[]; dow: number; sport: string; name: string; dates: string[];
  /** Index im Wochenaufbau bzw. in teamsOf(profile) */ slot?: number; team?: number; to?: number; shortMin?: number; brk?: { from: string; to: string; label: string } }

const DOW_LONG = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
const DOW_SHORT = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const SPORT: Record<string, string> = { swim: 'Schwimmen', bike: 'Rad', run: 'Laufen', strength: 'Kraft' };
const dowOf = (date: string) => new Date(date + 'T12:00:00Z').getUTCDay();
const r5 = (x: number) => Math.max(5, Math.round(x / 5) * 5);
const dm = (date: string) => `${+date.slice(8, 10)}.${+date.slice(5, 7)}.`;
/** Rollen im Wochenaufbau, deren Dauer aus slot.min kommt (nur dort wirkt „kürzer“) */
const MIN_ROLES = ['full', 'upper', 'lower', 'easy', 'key', 'brick'];

type Occ = { date: string; s: any; st: 'done' | 'skip' | 'none' };
function history(state: any, weeks: any[], today: string, days = 70): Occ[] {
  const out: Occ[] = [];
  for (const d of C.planDays(weeks)) {
    if (d.date >= today || d.date < C.addDays(today, -days)) continue;
    if (C.illnessAt(state.illnessPeriods, d.date)) continue;
    for (const s of C.liveSessions(d)) {
      const x = ((state.sessions || {})[s.id]) || {};
      out.push({ date: d.date, s, st: x.completed ? 'done' : x.skipped ? 'skip' : 'none' });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}
/** längste Folge von „ausgelassen“ unter den letzten n Einträgen (ohne „ohne Eintrag“) – und ob der letzte ausgelassen war */
function run3(list: Occ[], after: string | null, n = 6): Occ[] | null {
  const l = list.filter(o => o.st !== 'none').slice(-n);
  if (!l.length || l[l.length - 1].st !== 'skip') return null;
  let best: Occ[] = [], cur: Occ[] = [];
  for (const o of l) { if (o.st === 'skip' && (!after || o.date > after)) { cur.push(o); if (cur.length > best.length) best = [...cur]; } else cur = []; }
  return best.length >= 3 ? best : null;
}
const teamIndexOf = (p: any, s: any): number => {
  const ts = teamsOf(p); const t = String(s.title || '');
  return ts.findIndex(x => x && x.name && t.startsWith(x.name));
};
/** Wie viele Einheiten liegen an jedem Wochentag (nächste volle Woche des Plans bzw. Wochenaufbau) – für „verschieben auf …“ */
function dayLoad(p: any, weeks: any[], state: any, today: string): { n: number[]; sports: string[][]; long: boolean[]; hard: boolean[] } {
  const n = [0, 0, 0, 0, 0, 0, 0], sports: string[][] = [[], [], [], [], [], [], []], long = Array(7).fill(false), hard = Array(7).fill(false);
  const wp = p && p.weekPattern && Array.isArray(p.weekPattern.slots) && p.weekPattern.slots.length ? p.weekPattern : null;
  if (wp) for (const sl of wp.slots) { if (sl.role === 'brick') continue; n[sl.dow]++; sports[sl.dow].push(sl.sport); if (sl.role === 'long') long[sl.dow] = true; if (sl.role === 'key') hard[sl.dow] = true; }
  else {
    const [mon] = C.weekRange(C.addDays(today, 7));
    for (const d of C.planDays(weeks).filter((x: any) => x.date >= mon && x.date <= C.addDays(mon, 6))) for (const s of C.plannedSessions(state, d)) {
      if (s.fixed) continue; const w = dowOf(d.date); n[w]++; sports[w].push(s.sport); if (C.isLong(s)) long[w] = true; if (C.isHard(s)) hard[w] = true;
    }
  }
  for (const ts of teamsOf(p || {}).map(normTeam)) for (const w of [...(ts.trainingDays || []), ...(ts.gameDays || [])]) { n[w]++; hard[w] = hard[w] || (ts.gameDays || []).includes(w); }
  return { n, sports, long, hard };
}
function moveTarget(p: any, weeks: any[], state: any, today: string, dow: number, sport: string, isLongS: boolean, isHardS: boolean): number | null {
  const L = dayLoad(p, weeks, state, today);
  const cand = [1, 2, 3, 4, 5, 6, 0].filter(w => w !== dow && !L.sports[w].includes(sport)
    && !(isLongS && (L.long[w] || (w !== 0 && w !== 6)))   // lange Einheit nur aufs Wochenende und nicht neben eine andere lange
    && !(isHardS && (L.hard[w] || L.hard[(w + 6) % 7] || L.hard[(w + 1) % 7])) && L.n[w] < 2);
  if (!cand.length) return null;
  const dist = (w: number) => ((w - dow + 7) % 7);
  return cand.sort((a, b) => L.n[a] - L.n[b] || dist(a) - dist(b))[0];
}

const ASK_WORD: Record<string, string> = { move: 'verschieben', short: 'kürzer', drop: 'streichen' };
function askLine(o: SkipOption[]): string { const w = o.map(x => ASK_WORD[x.key]).filter(Boolean); const t = w.length > 1 ? `${w.slice(0, -1).join(', ')} oder ${w[w.length - 1]}` : w[0] || 'streichen'; return t.charAt(0).toUpperCase() + t.slice(1) + '?'; }
/** offene Fragen (höchstens eine je Einheit bzw. Termin), wichtigste zuerst */
export function skipAsks(state: any, baseWeeks: any[], p0: any, today: string): SkipAsk[] {
  const p: any = p0 || {}; const asked = p.skipAsked || {};
  const weeks = C.applyAdjustments(baseWeeks || [], (state && state.adjustments) || {});
  const H = history(state || {}, weeks, today);
  const out: SkipAsk[] = [];
  const future = (pred: (s: any, date: string) => boolean) => C.planDays(weeks).filter((d: any) => d.date > today && d.date <= C.addDays(today, 21)).some((d: any) => C.plannedSessions(state, d).some((s: any) => pred(s, d.date)));
  // 1) feste Termine (Teamsport): 3 Wochen hintereinander jeder Termin ausgelassen
  teamsOf(p).forEach((ts0, ti) => {
    const ts = normTeam(ts0); const sig = `team:${ti}:${ts.name || ''}`;
    const occ = H.filter(o => o.s.fixed && !o.s.race && teamIndexOf(p, o.s) === ti);
    if (occ.length < 3) return;
    const byWeek = new Map<string, Occ[]>(); for (const o of occ) { const w = C.weekRange(o.date)[0]; byWeek.set(w, [...(byWeek.get(w) || []), o]); }
    const wk = [...byWeek.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([w, l]) => ({ date: w, s: l[0].s, st: (l.some(x => x.st === 'done') ? 'done' : l.every(x => x.st === 'skip') ? 'skip' : 'none') as Occ['st'], all: l }));
    const r = run3(wk as any, asked[sig] || null, 4); if (!r) return;
    if (!future((s, d) => s.fixed && teamIndexOf(p, s) === ti) || teamOffReason(ts, C.addDays(today, 1), p.region) === 'break') return;
    const m = +today.slice(5, 7);
    const brk = m >= 10 || m <= 2 ? { from: today.slice(5), to: m <= 2 ? '03-15' : '01-31', label: 'Winterpause' } : m >= 5 && m <= 8 ? { from: today.slice(5), to: '08-31', label: 'Sommerpause' } : { from: today.slice(5), to: C.addDays(today, 28).slice(5), label: 'Pause' };
    // Beginn der ganzen Folge ausgelassener Wochen (nicht nur der letzten 4)
    const ws = (wk as any[]).filter(x => x.st !== 'none'); let i0 = ws.length - 1; while (i0 > 0 && ws[i0 - 1].st === 'skip') i0--;
    const first = occ.filter(o => o.st === 'skip' && o.date >= ws[i0].date)[0];
    const name = ts.name || 'Teamsport';
    out.push({ kind: 'team', sig, team: ti, dow: -1, sport: isTeamGame(ts) ? 'football' : (ts.sport || 'football'), name, dates: occ.filter(o => o.date >= ws[i0].date && o.st === 'skip').map(o => o.date), brk,
      title: `${name}: ${brk.label}?`,
      text: `Seit ${first ? DOW_SHORT[dowOf(first.date)] + ' ' + dm(first.date) : dm(r[0].date)} hast du jeden ${name}-Termin ausgelassen.`,
      options: [
        { key: 'break', label: `${brk.label} bis ${fmtDayMonth(brk.to)}`, preview: [`${name}: ${brk.label} ${fmtDayMonth(brk.from)}–${fmtDayMonth(brk.to)}`, 'Die frei gewordenen Tage plant die App neu.'] },
        { key: 'other', label: 'Anderer Zeitraum', preview: [], go: 'mehr:beruecksichtigungen' },
        { key: 'keep', label: 'Geht weiter', preview: [] }] });
  });
  // 3) Auftrag 57 (Punkt 4): Pause des Teams in den nächsten 14 Tagen, der Plan ersetzt noch nichts (gebaut vor dieser Version) – einmal mit
  //    Vorschau anbieten; Übernehmen plant neu (frei gewordener Tag, Teil der Belastung), „So lassen“ merkt es (pauseFill 'off')
  if (p.pauseFill == null) {
    const mon = C.weekRange(C.addDays(today, 1))[0];
    const wk = [0, 7].map(k => ({ mon: C.addDays(mon, k), b: teamBreakWeek(p, C.addDays(mon, k)) })).find(x => x.b.minutes > 0);
    const sig = wk ? `pause:${wk.b.label}:${wk.b.to}` : '';
    const has = C.planDays(weeks).some((d: any) => d.date > today && (d.sessions || []).some((s: any) => s && s.breakFill));
    if (wk && !asked[sig] && !has) {
      // typische Woche der Pause (die erste kann angeschnitten sein, z. B. Saisonbeginn am 1.1.)
      const full = [0, 7, 14, 21, 28, 35].map(k => teamBreakWeek(p, C.addDays(wk.mon, k))).filter(b => b.label === wk.b.label).reduce((m, b) => b.minutes > m.minutes ? b : m, wk.b);
      const extra = Math.round(full.minutes * BREAK_SHARE / 5) * 5; const days = full.dows.slice().sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map(d => DOW_SHORT[d]).join(' oder ');
      const until = wk.b.to ? fmtDayMonth(wk.b.to) : '';
      const lines = [`Eine lockere Einheit an einem frei gewordenen Tag (${days})`, ...(teamsOf(p).map(normTeam).some(ts => ts.gameDays.some(g => wk.b.dows.includes(g))) ? ['Der Tag vor dem Spiel ist wieder frei für eine harte Einheit'] : []), `Etwa +${extra} min pro Woche${until ? ' bis ' + until : ''} (soweit deine Zeit reicht), danach wieder wie vorher`];
      out.push({ kind: 'pause', sig, dow: -1, sport: 'football', name: wk.b.label || 'Pause', dates: [], title: `${wk.b.label || 'Pause'}: Plan anpassen?`,
        text: `In der ${wk.b.label || 'Pause'} fallen pro Woche etwa ${full.minutes} min Training weg. Ich würde einen Teil ersetzen.`,
        options: [{ key: 'fill', label: 'Übernehmen', preview: lines }, { key: 'keep', label: 'So lassen', preview: [] }] });
    }
  }
  // 2) gleiche Einheit am gleichen Wochentag 3-mal hintereinander ausgelassen
  const groups = new Map<string, Occ[]>();
  for (const o of H) { if (o.s.fixed || o.s.race || C.isTestOrRace(o.s) || o.s.sport === 'football') continue; const dow = dowOf(o.s.movedFrom || o.date); const k = `${dow}:${o.s.sport}`; groups.set(k, [...(groups.get(k) || []), o]); }
  const wp = p.weekPattern && Array.isArray(p.weekPattern.slots) && p.weekPattern.slots.length ? p.weekPattern : null;
  for (const [k, list] of groups) {
    const [dowS, sport] = k.split(':'); const dow = +dowS; const sig = `slot:${k}`;
    const r = run3(list, asked[sig] || null); if (!r) continue;
    if (!future((s, d) => !s.fixed && s.sport === sport && dowOf(d) === dow)) continue;
    const last = r[r.length - 1].s;
    const slot = wp ? wp.slots.findIndex((sl: any) => sl.dow === dow && sl.sport === sport && sl.role !== 'brick') : -1;
    if (wp && slot < 0) continue;   // fester Wochenaufbau ohne passenden Platz: nichts Dauerhaftes zu ändern
    const sl = slot >= 0 ? wp.slots[slot] : null;
    const isLongS = sl ? sl.role === 'long' : C.isLong(last); const isHardS = sl ? sl.role === 'key' : C.isHard(last);
    const to = moveTarget(p, weeks, state, today, dow, sport, isLongS, isHardS);
    const cur = sl && sl.min ? Math.round((sl.min[0] + sl.min[1]) / 2) : last.plannedMinutes || 0;
    const shortMin = cur >= 30 && (!sl || MIN_ROLES.includes(sl.role)) ? Math.max(sport === 'strength' ? 15 : 20, r5(cur * 0.6)) : 0;
    const name = sport === 'bike' && isLongS ? 'Lange Ausfahrt' : sport === 'run' && isLongS ? 'Langer Lauf' : SPORT[sport] || shortTitle(last.title);
    const perWeek = wp ? wp.slots.filter((x: any) => x.sport === sport && x.role !== 'brick').length : null;
    const opts: SkipOption[] = [];
    if (to != null) opts.push({ key: 'move', label: `Auf ${DOW_LONG[to]}`, preview: [`${name}: ${DOW_SHORT[dow]} → ${DOW_SHORT[to]}, ab nächster Woche`] });
    if (shortMin && shortMin < cur) opts.push({ key: 'short', label: `Kürzer: ${shortMin} min`, preview: [`${name} am ${DOW_LONG[dow]}: ${shortMin} statt ${cur} min`] });
    opts.push({ key: 'drop', label: 'Streichen', preview: [`${name} am ${DOW_LONG[dow]} fällt weg${perWeek != null ? (perWeek > 1 ? ` (${SPORT[sport] || sport} dann ${perWeek - 1}× pro Woche)` : ` (dann kein ${SPORT[sport] || sport} mehr im Plan)`) : ''}`] });
    opts.push({ key: 'keep', label: 'Bleibt so', preview: [] });
    out.push({ kind: 'slot', sig, slot: slot >= 0 ? slot : undefined, dow, sport, name, to: to ?? undefined, shortMin, dates: r.map(o => o.date),
      title: `${name} am ${DOW_LONG[dow]}?`,
      // die Frage nennt genau die angebotenen Wege (ohne freien Tag kein „verschieben“)
      text: `${r.length}-mal hintereinander ausgelassen (${r.map(o => dm(o.date)).join(', ')}). ${askLine(opts)}`, options: opts });
  }
  // Termine zuerst (größte Wirkung), dann die am längsten ausgelassenen Einheiten
  return out.sort((a, b) => (a.kind === 'team' ? 0 : 1) - (b.kind === 'team' ? 0 : 1) || b.dates.length - a.dates.length);
}

/** Antwort übernehmen. profile = neues Profil (Neuplanung nötig, wenn replan), adjustments = Änderungen für die kommenden Wochen
    (ohne festen Wochenaufbau). Immer wird die Frage als beantwortet gemerkt. */
export function applySkipAsk(state: any, baseWeeks: any[], p0: any, today: string, sig: string, key: SkipKey, from?: string): { profile: any; adjustments: any[]; replan: boolean; lines: string[] } | null {
  const q = skipAsks(state, baseWeeks, p0, today).find(x => x.sig === sig); if (!q) return null;
  const o = q.options.find(x => x.key === key); if (!o) return null;
  const p: any = { ...p0, skipAsked: { ...((p0 && p0.skipAsked) || {}), [sig]: today } };
  if (q.kind === 'pause') { p.pauseFill = key === 'fill' ? 'on' : 'off'; return { profile: p, adjustments: [], replan: key === 'fill', lines: key === 'fill' ? o.preview : [] }; }
  if (key === 'keep' || key === 'other') return { profile: p, adjustments: [], replan: false, lines: [] };
  if (q.kind === 'team') {
    const list = teamsOf(p).map(normTeam); const ts = list[q.team!]; if (!ts || !q.brk) return null;
    list[q.team!] = { ...ts, breaks: [...(ts.breaks || []), q.brk] };
    p.teamSport = list[0] || null; p.moreTeams = list.slice(1);
    return { profile: p, adjustments: [], replan: true, lines: o.preview };
  }
  const wp = p.weekPattern && Array.isArray(p.weekPattern.slots) ? p.weekPattern : null;
  if (wp && q.slot != null) {
    const slots = wp.slots.map((x: any) => ({ ...x }));
    if (key === 'move' && q.to != null) { slots[q.slot].dow = q.to; slots.forEach((x: any) => { if (x.role === 'brick' && x.dow === q.dow && q.sport === 'bike') x.dow = q.to; }); }
    else if (key === 'short' && q.shortMin) slots[q.slot].min = [q.shortMin, q.shortMin];
    else if (key === 'drop') slots.splice(q.slot, 1);
    p.weekPattern = { ...wp, slots };
    // Häufigkeit unter Berücksichtigungen folgt dem Wochenaufbau (sonst fragt die Angaben-Prüfung gleich wieder)
    if (key === 'drop' && p.freq && Array.isArray(p.freq[q.sport])) { const n = slots.filter((x: any) => x.sport === q.sport && x.role !== 'brick').length; p.freq = { ...p.freq, [q.sport]: [n, n] }; }
    return { profile: p, adjustments: [], replan: true, lines: o.preview };
  }
  // ohne festen Wochenaufbau: jede kommende Einheit dieses Wochentags über applyAdjustments
  const weeks = C.applyAdjustments(baseWeeks || [], state.adjustments || {});
  const start = from || C.addDays(today, 1);
  const adj: any[] = []; const g = `skiprep-${q.dow}-${q.sport}-${today}`;
  for (const d of C.planDays(weeks).filter((x: any) => x.date >= start)) for (const s of C.plannedSessions(state, d)) {
    if (s.fixed || s.race || s.sport !== q.sport || dowOf(d.date) !== q.dow || C.isTestOrRace(s) || s.locked) continue;
    const base = { id: `${g}-${s.id}`, group: g, sessionId: s.id, reason: 'Wiederholt ausgelassen' };
    if (key === 'drop') adj.push({ ...base, type: 'cancel', what: `${shortTitle(s.title)} gestrichen` });
    else if (key === 'short' && q.shortMin) adj.push({ ...base, type: 'modify', set: { plannedMinutes: Math.min(s.plannedMinutes || q.shortMin, q.shortMin) }, what: `${shortTitle(s.title)} kürzer` });
    else if (key === 'move' && q.to != null) { const to = C.addDays(d.date, (q.to - q.dow + 7) % 7); if (to <= C.weekRange(d.date)[1]) adj.push({ ...base, type: 'move', to, what: `${shortTitle(s.title)} auf ${DOW_SHORT[q.to]}` }); }
  }
  return { profile: p, adjustments: adj, replan: false, lines: o.preview };
}
