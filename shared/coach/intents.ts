/* Freies Schreiben mit dem Coach ohne KI (Auftrag 4 D2): die Engine erkennt typische Fragen und Aussagen
   (mehr als 40 Absichten, viele Formulierungen, Tippfehler-tolerant) und antwortet mit echten Daten.
   Antworten können Aktionen vorschlagen (Krankheit eintragen, Woche umplanen, Einheit verschieben …),
   die erst nach Bestätigung im Chat ausgeführt werden. Versteht sie etwas nicht, sagt sie ehrlich, was sie kann. */
import * as C from '../core';
import { ironWho } from './analysis';
import type { EngineCtx } from './engine';
import { readinessFacts, readinessOf } from './engine';
import { answerQuick } from './quick';
import { checkMessage } from './safety';
import { joinDe, de, dowName } from './texts';
import { sleepNeed, isMinor } from '../profile';
import { mainGoal, nextGoal, GOALS, goalPath, pathHint } from '../goals';
import { parseConsiderations } from '../considerations';
import { hrZonesFor, powerZonesFor, swimZonesFor } from '../sports';
import { restDayReason } from '../trainingrules';
import { loadSeriesFromDaily } from '../load';
import { structureOf, structureText } from './explain';
import { shortTitle } from '../texttidy';
import { mmss as mmssI } from '../i18n'; // Auftrag 54: eine Stelle für Minuten:Sekunden (vorher „1:60“)
const KNOWLEDGE_REST = 'In der Pause passt sich der Körper an das Training an und wird stärker.';

export interface ChatAction { label: string; kind: 'illness-start' | 'illness-end' | 'add-note' | 'adjust' | 'go' | 'say' | 'rule-fix'; payload?: any }
export interface ChatReply { intent: string; text: string; actions?: ChatAction[]; suggestions?: string[] }
type Extra = { scores?: any[]; prognosis?: any; form?: any };

/* ---------- Text normalisieren und unscharf vergleichen ---------- */
export function norm(s: string): string {
  return String(s || '').toLowerCase().replace(/\b(am|den|auf|zum|bis|vom|ab|nach)\s+(\d{1,2})\.(\d{1,2})\.?(?![\d.,])/g, (_m, p, dd, mm) => +dd >= 1 && +dd <= 31 && +mm >= 1 && +mm <= 12 ? `${p} d${+dd}m${+mm}` : _m).replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
}
function lev(a: string, b: string): number {
  if (a === b) return 0; if (Math.abs(a.length - b.length) > 2) return 3;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
/* Wortanfang passt (Knie → knies, knieschmerzen) oder höchstens 1-2 Tippfehler */
/* echte Wörter, die nur zufällig einem Stichwort ähneln (gedicht ≈ gewicht, ueber ≈ uebel) */
const NEAR_REAL = new Set(['gedicht', 'gedichte', 'ueber', 'geduld', 'gericht', 'gerichte']);
function wordHit(tok: string, key: string): boolean {
  if (tok === key) return true;
  if(['schmerz','schmerzen','beschwerden'].includes(key) && tok.includes(key))return true;
  if (NEAR_REAL.has(tok)) return false;
  if (key.length >= 4 && tok.startsWith(key)) return true;
  if (key.length >= 5 && tok.length >= 5 && lev(tok.slice(0, key.length + 1), key) <= 1) return true;
  if (key.length >= 8 && lev(tok, key) <= 2) return true;
  return false;
}
function has(toks: string[], words: string[]): boolean {
  return words.some(w => w.includes(' ') ? toks.join(' ').includes(w) : toks.some(t => wordHit(t, w)));
}

/* ---------- Erkennung von Tagen, Sportarten, Körperteilen ---------- */
const DAYS: [string[], number][] = [[['montag', 'mo'], 1], [['dienstag', 'di'], 2], [['mittwoch', 'mi'], 3], [['donnerstag', 'do'], 4], [['freitag', 'fr'], 5], [['samstag', 'sa', 'sonnabend'], 6], [['sonntag', 'so'], 0]];
function dayIn(toks: string[], today: string): string | null {
  if (toks.includes('heute')) return today;
  for (const t of toks) { const m = /^d(\d{1,2})m(\d{1,2})$/.exec(t); if (m) { const y = +today.slice(0, 4); let x = `${y}-${String(+m[2]).padStart(2, '0')}-${String(+m[1]).padStart(2, '0')}`; if (x < C.addDays(today, -60)) x = `${y + 1}${x.slice(4)}`; return x; } }
  if (toks.includes('morgen') && !toks.includes('guten')) return C.addDays(today, 1);
  if (toks.includes('uebermorgen')) return C.addDays(today, 2);
  for (const [w, d] of DAYS) if (toks.some(t => w.includes(t) && (t.length > 2 || w[1] === t) || w.some(x => x.length > 3 && wordHit(t, x)))) {
    for (let i = 0; i < 7; i++) { const dt = C.addDays(today, i); if (new Date(dt + 'T12:00:00Z').getUTCDay() === d) return dt; }
  }
  return null;
}
const SPORT_WORDS: [string[], string][] = [[['lauf', 'laufen', 'joggen', 'lauf', 'run', 'langen lauf', 'langer lauf'], 'run'], [['rad', 'radfahren', 'fahrrad', 'ausfahrt', 'bike', 'rolle'], 'bike'], [['schwimmen', 'schwimm', 'kraulen'], 'swim'], [['kraft', 'krafttraining', 'gym'], 'strength']];
function sportIn(toks: string[]): string | null { for (const [w, s] of SPORT_WORDS) if (has(toks, w)) return s; return null; }
const BODY: [string, string][] = [['knie', 'Knie'], ['leiste', 'Leiste'], ['achilles', 'Achillessehne'], ['wade', 'Wade'], ['schienbein', 'Schienbein'], ['ruecken', 'Rücken'], ['schulter', 'Schulter'], ['huefte', 'Hüfte'], ['fuss', 'Fuß'], ['sprunggelenk', 'Sprunggelenk'], ['oberschenkel', 'Oberschenkel'], ['nacken', 'Nacken'], ['ferse', 'Ferse']];
function bodyIn(toks: string[]): string | null { for (const [k, l] of BODY) if (toks.some(t => wordHit(t, k))) return l; return null; }

/* ---------- Plan-Hilfen ---------- */
const weeksOf = (ctx: EngineCtx) => C.applyAdjustments(ctx.baseWeeks, ctx.state.adjustments || {});
const dayOf = (ctx: EngineCtx, date: string) => C.planDays(weeksOf(ctx)).find((d: any) => d.date === date) || null;
/* Auftrag 53: ohne Gestrichenes, Entferntes und vom Nutzer Ausgelassenes (eine Stelle: C.plannedSessions) */
const live = (d: any, ctx: any) => C.plannedSessions(ctx.state, d);
const sessLine = (s: any) => `${s.title}${s.plannedMinutes && !/\d+ min/.test(s.title) ? ` (${s.plannedMinutes} min)` : ''}`;
const EST_NAME: Record<string, string> = { lthrRun: 'Schwellenpuls Laufen', thresholdPaceRunSec: 'Schwellen-Pace Laufen', lthrBike: 'Schwellenpuls Rad', thresholdSpeedBikeKmh: 'Schwellen-Tempo Rad', ftp: 'FTP', cssSec: 'Schwimm-Schwelle (CSS)', maxHr: 'max. Puls' };
const fmtD = (d: string) => `${dowName(d)} ${d.slice(8)}.${d.slice(5, 7)}.`;
const gid = () => 'chat-' + Date.now();

/* Tag freimachen: Einheiten auf freie Tage derselben Woche verschieben, sonst streichen */
export function clearDay(ctx: EngineCtx, date: string): { adj: any[]; text: string } {
  const weeks = weeksOf(ctx);
  const w = weeks.find((x: any) => x.days.some((d: any) => d.date === date));
  const day = dayOf(ctx, date);
  const list = live(day, ctx).filter((s: any) => !s.fixed && !s.race && !s.locked && !((ctx.state.sessions || {})[s.id] || {}).completed);
  if (!list.length) return { adj: [], text: `Am ${fmtD(date)} ist nichts geplant, das ich verschieben müsste.` };
  const group = gid(); const adj: any[] = []; const done: string[] = [];
  const free = (w ? w.days : []).filter((d: any) => d.date !== date && d.date >= ctx.today).map((d: any) => ({ d, n: live(d, ctx).length, hard: live(d, ctx).some((s: any) => C.isHard(s)) }));
  for (const s of list) {
    const hard = C.isHard(s);
    const cand = free.filter(x => x.n < 2 && !x.d.sessions.some((y: any) => y.sport === s.sport && !y.cancelled) && !(hard && (x.hard || free.some(z => z.hard && Math.abs(+new Date(z.d.date) - +new Date(x.d.date)) === 86400000)))).sort((a, b) => a.n - b.n)[0];
    if (cand) { adj.push({ id: `${group}-${s.id}`, group, type: 'move', sessionId: s.id, from: date, to: cand.d.date, what: `${s.title} → ${fmtD(cand.d.date)}`, reason: 'Du hast an dem Tag keine Zeit' }); cand.n++; if (hard) cand.hard = true; done.push(`${s.title} auf ${fmtD(cand.d.date)}`); }
    else { adj.push({ id: `${group}-${s.id}`, group, type: 'cancel', sessionId: s.id, what: `${s.title} entfällt`, reason: 'Du hast an dem Tag keine Zeit, kein passender Platz in der Woche' }); done.push(`${s.title} entfällt`); }
  }
  return { adj, text: `Vorschlag für ${fmtD(date)}: ${joinDe(done)}.` };
}

/* Auftrag 40 (Vorschlag 6): Zonen je Sportart aus den Schwellen im Profil (Laufen/Rad Puls, Rad Watt, Schwimmen Pace pro 100 m) */
const mmssZ = (sec: number) => mmssI(sec);
function zonesAnswer(ctx: EngineCtx, t: string[]): string {
  const th: any = ctx.profile.thresholds || {}; const est: string[] = th.estimated || [];
  const ZS = ['run', 'bike', 'swim']; const asked = sportIn(t);
  const mine = (ctx.profile.sports || []).filter((x: string) => ZS.includes(x));
  const list = asked && ZS.includes(asked) ? [asked] : mine.length ? mine : ['run'];
  const parts: string[] = []; const guessed: string[] = []; const missing: string[] = [];
  for (const sp of list) {
    if (sp === 'run') {
      if (!th.lthrRun) { missing.push('Laufen'); continue; }
      const z = hrZonesFor(th.lthrRun); parts.push(`Laufen: Zone 2 (locker) ${z[1].lo}-${z[1].hi}, Zone 4 (Schwelle) ${z[3].lo}-${z[3].hi} Schläge`);
      if (est.includes('lthrRun')) guessed.push('Laufen');
    } else if (sp === 'bike') {
      const bits: string[] = [];
      if (th.ftp) { const z = powerZonesFor(th.ftp); bits.push(`Zone 2 ${z[1].lo}-${z[1].hi} W, Zone 4 ${z[3].lo}-${z[3].hi} W`); }
      if (th.lthrBike) { const z = hrZonesFor(th.lthrBike); bits.push(`Puls Zone 2 ${z[1].lo}-${z[1].hi}, Zone 4 ${z[3].lo}-${z[3].hi}`); }
      if (!bits.length) { missing.push('Rad'); continue; }
      parts.push(`Rad: ${bits.join('; ')}`);
      if ((th.ftp && est.includes('ftp')) || (!th.ftp && est.includes('lthrBike'))) guessed.push('Rad');
    } else if (sp === 'swim') {
      if (!th.cssSec) { missing.push('Schwimmen'); continue; }
      const z = swimZonesFor(th.cssSec); parts.push(`Schwimmen: Zone 2 (locker) ${mmssZ(z[1].fast)}-${mmssZ(z[1].slow)}, Zone 4 (CSS) ${mmssZ(z[3].fast)}-${mmssZ(z[3].slow)} pro 100 m`);
      if (est.includes('cssSec')) guessed.push('Schwimmen');
    }
  }
  if (!parts.length) return `Für ${joinDe(missing)} habe ich noch keine Schwelle. Ein Test macht die Zonen genau: Mehr → Zonen und Tests.`;
  return `${parts.join('. ')}.${guessed.length ? ` Geschätzt aus deinem Profil: ${joinDe(guessed)}. Ein Test macht die Werte genau.` : ''}${missing.length ? ` Für ${joinDe(missing)} fehlt noch eine Schwelle.` : ''} Alle Zonen stehen unter Mehr → Zonen und Tests.`;
}

/* Auftrag 40 (Vorschlag 5): „Wie fit bin ich?“ und „Bin ich übertrainiert?“ – aus Gesamt-Form, Scores, Ampel und Belastung (CTL/ATL/TSB) */
function loadNow(ctx: EngineCtx): { ctl: number; atl: number; tsb: number; ratio: number | null } | null {
  try {
    const loads: Record<string, number> = {};
    C.dailyLoadEntries({ ...ctx.state, profile: ctx.profile }, weeksOf(ctx)).forEach((e: any) => { loads[e.date] = (loads[e.date] || 0) + e.load; });
    const last: any = loadSeriesFromDaily(loads, ctx.state.trend || [], ctx.today, ctx.state.settings).at(-1);
    return last ? { ctl: last.ctl, atl: last.atl, tsb: last.tsb, ratio: last.loadRatio } : null;
  } catch (e) { return null; }
}
const SPN: Record<string, string> = { run: 'Laufen', bike: 'Rad', swim: 'Schwimmen', strength: 'Kraft' };
function fitnessAnswer(ctx: EngineCtx, x: Extra): string {
  const out: string[] = [];
  const g = mainGoal(ctx.goals, ctx.today);
  const f = x && x.form;
  if (f && typeof f.score === 'number') out.push(`Gesamt-Form ${f.score} von 100${g ? ` für ${g.name}` : ''}: deine Trainingsbelastung der letzten Wochen (Fitness ${Math.round(f.ctl || 0)}) im Vergleich zu dem, was ${g ? 'das Ziel' : 'allgemeine Fitness'} etwa braucht (${f.target}).`);
  else { const L = loadNow(ctx); out.push(L && L.ctl >= 1 ? `Deine Fitness (Belastung der letzten etwa 6 Wochen) liegt bei ${Math.round(L.ctl)}.` : 'Deine Fitness kann ich noch nicht berechnen: Dafür brauche ich erledigte Einheiten mit Dauer.'); }
  const sc = (x && x.scores || []).filter((s: any) => s && typeof s.score === 'number');
  if (sc.length) out.push(`Scores: ${sc.map((s: any) => `${SPN[s.sport] || s.sport} ${s.score}`).join(', ')}.`);
  const R: any = readinessOf(ctx);
  if (R && R.level <= 2) out.push(`Heute: Ampel ${['grün', 'gelb', 'rot'][R.level]}.`);
  if (!out.length) return 'Dafür habe ich noch zu wenig Daten. Trag ein paar Einheiten mit Dauer und Puls ein oder verbinde deine Uhr, dann sehe ich deine Form. Den Stand siehst du unter Fortschritt.';
  out.push('Mehr unter Fortschritt.');
  return out.join(' ');
}
function overtrainedAnswer(ctx: EngineCtx): string {
  const signs: string[] = []; const ok: string[] = [];
  const R: any = readinessOf(ctx);
  if (R && R.level === 2) signs.push('deine Ampel ist heute rot'); else if (R && R.level === 1) signs.push('deine Ampel ist heute gelb'); else if (R && R.level === 0) ok.push('Ampel grün');
  const L = loadNow(ctx);
  if (L && L.ctl > 0) {
    if (L.tsb < -30) signs.push(`du bist sehr müde (Frische ${Math.round(L.tsb)})`); else ok.push(`Frische ${L.tsb > 0 ? '+' : ''}${Math.round(L.tsb)}`);
    if (L.ratio != null && L.ratio > 1.5) signs.push(`die letzte Woche war viel mehr als gewohnt (${de(L.ratio)}-fach)`);
  }
  const b = C.baselineOf(ctx.state.trend, ctx.state.illnessPeriods, ctx.today, 'restingHR');
  const rhr = (ctx.state.trend || []).filter((p: any) => p && p.restingHR && p.date <= ctx.today && p.date > C.addDays(ctx.today, -4));
  if (b && b.n >= C.MIN_DAYS && rhr.length >= 2 && rhr.every((p: any) => p.restingHR >= b.mean + 5)) signs.push(`dein Ruhepuls ist seit ${rhr.length} Tagen erhöht`);
  const tail = ' Übertraining entsteht über Wochen: anhaltende Müdigkeit, schlechtere Leistung trotz Pause, schlechter Schlaf. Hält das länger als 2 Wochen an, sprich mit einer Ärztin oder einem Arzt.';
  if (signs.length) return `Ein paar Warnzeichen: ${joinDe(signs)}. Dann 2-3 Tage locker oder frei, viel Schlaf und gut essen.${tail}`;
  if (!ok.length) return `Dafür habe ich noch zu wenig Werte (Morgenwerte oder Einheiten mit Dauer). Achte auf dein Gefühl.${tail}`;
  return `Keine Zeichen von Übertraining: ${joinDe(ok)}.${tail}`;
}

/* Auftrag 43: „Warum bin ich unfitter geworden?“ – mit den vorhandenen Daten: Fitness (CTL) jetzt und vor 4 bzw. 8 Wochen, echtes Training
   der letzten 4 Wochen, Krankheit, Prognose; dazu, wie der Wiederaufbau läuft (Plan steigert höchstens 10 % pro Woche, Stufen nach Pause zurück). */
function formLossAnswer(ctx: EngineCtx, x: Extra): string {
  const weeks = weeksOf(ctx);
  const loads: Record<string, number> = {};
  try { C.dailyLoadEntries({ ...ctx.state, profile: ctx.profile }, weeks).forEach((e: any) => { loads[e.date] = (loads[e.date] || 0) + e.load; }); } catch (e) { /* ohne Daten */ }
  const series: any[] = (() => { try { return loadSeriesFromDaily(loads, ctx.state.trend || [], ctx.today, ctx.state.settings); } catch (e) { return []; } })();
  const at = (d: string) => { const p = series.filter((s: any) => s.date <= d).at(-1); return p && p.ctl > 0 ? p.ctl : null; };
  const now = at(ctx.today), w4 = at(C.addDays(ctx.today, -28)), w8 = at(C.addDays(ctx.today, -56));
  const out: string[] = [];
  if (now != null && w4 != null) out.push(now < w4 - 1 ? `Deine Fitness ist in 4 Wochen von ${Math.round(w4)} auf ${Math.round(now)} gesunken${w8 != null ? ` (vor 8 Wochen ${Math.round(w8)})` : ''}.` : `Deine Fitness liegt bei ${Math.round(now)}, vor 4 Wochen bei ${Math.round(w4)} – also kaum gesunken.`);
  const real = C.actualTraining(ctx.state, ctx.baseWeeks, ctx.today);
  const h = (m: number) => de(Math.round(m / 6) / 10);
  if (real && real.weeksMin) out.push(`Trainiert hast du zuletzt ${real.weeksMin.slice().reverse().map((m: number) => h(m) + ' h').join(', ')} pro Woche (die letzte Zahl ist diese Woche).`);
  const ill = (ctx.state.illnessPeriods || []).filter((p: any) => p && p.start >= C.addDays(ctx.today, -56));
  if (ill.length) out.push(`Dazu warst du ${ill.length === 1 ? 'einmal' : ill.length + '-mal'} krank – in der Zeit sinkt die Fitness, das ist normal.`);
  const p = x && x.prognosis; const r = p && p.ok && (p.race ? p.race.total : p.total);
  if (r) { const f = (s: number) => { s = Math.round(s); const hh = Math.floor(s / 3600), mm = Math.floor(s % 3600 / 60); return hh ? `${hh}:${String(mm).padStart(2, '0')} h` : `${mm} min`; }; out.push(`Die Prognose für dein Ziel liegt gerade bei ${f(r.low)} bis ${f(r.high)}.`); }
  if (!out.length) return 'Dafür habe ich noch zu wenig Daten (Einheiten mit Dauer oder Puls). Grundsätzlich: Nach 1-2 Wochen Pause ist kaum etwas verloren, nach 4 Wochen sinkt die Ausdauer spürbar und kommt in etwa derselben Zeit wieder.';
  out.push('Wiederaufbau: Die Grundlage kommt schneller zurück als die Tempohärte. Der Plan steigert wieder höchstens etwa 10 % pro Woche, nach einer Pause beginnen Intervalle eine Stufe tiefer, und nach etwa so vielen Wochen, wie die Pause gedauert hat, bist du meist wieder auf dem alten Stand.');
  return out.join(' ');
}
const CAFFEINE = (ctx: EngineCtx) => isMinor(ctx.profile, ctx.today)
  ? 'Koffein empfehle ich unter 18 nicht (Schlaf, Herz, Wachstum). Gut essen, trinken und genug schlafen bringt mehr.'
  : 'Koffein kann Ausdauer und Konzentration etwas verbessern: etwa 3 mg pro kg Körpergewicht 45-60 min vor dem Wettkampf oder einer harten Einheit (z. B. 1-2 Tassen Kaffee). Nur ausprobieren, was du vom Training kennst, nicht am Nachmittag (Schlaf) und nicht mehr als üblich. Bei Herzproblemen oder Bluthochdruck vorher ärztlich klären.';
const SWEAT = 'Schweißrate messen: vor und nach einer etwa einstündigen Einheit nackt wiegen, getrunkene Menge dazuzählen. Beispiel: 70,0 kg vorher, 69,2 kg nachher, 0,5 l getrunken → 1,3 l Schweiß pro Stunde. Im Wettkampf etwa 60-80 % davon ersetzen, bei Hitze mit Salz. Nicht mehr trinken, als du verlierst (Gewicht darf nicht steigen). Bei verschiedenen Temperaturen wiederholen.';
const GUT = 'Magen-Training: Der Magen gewöhnt sich an Verpflegung wie ein Muskel. In langen Einheiten mit 30 g Kohlenhydraten pro Stunde beginnen und über einige Wochen bis zur geplanten Wettkampfmenge steigern (bei langen Rennen 60-90 g). Dieselben Gels, Riegel und Getränke wie im Rennen nehmen, auch im wettkampfnahen Tempo üben. Nichts Neues am Renntag.';
const IRON = (ctx: EngineCtx) => `Anhaltende Müdigkeit trotz Erholung kann viele Gründe haben. ${isMinor(ctx.profile, ctx.today) ? 'Sprich mit deinen Eltern und lass beim Arzt' : 'Lass beim Arzt'} Blutwerte prüfen, vor allem Eisen (Ferritin) und Vitamin D – das kommt im Ausdauersport häufig vor, besonders bei ${ironWho(ctx.profile)}. Bitte nichts auf eigene Faust einnehmen, zu viel Eisen schadet. Bis dahin: mehr Schlaf, ein paar lockere Tage.`;

/* ---------- Absichten ---------- */
interface Intent { id: string; when: (toks: string[], raw: string) => boolean; answer: (ctx: EngineCtx, toks: string[], raw: string, x: Extra) => ChatReply | string }
const A = (...g: string[][]) => (toks: string[]) => g.every(words => has(toks, words));

/* Auftrag 53 (Vorschlag AJ): „Was steht heute an?“ – Kernaussage „Heute: …“, darunter der ganze Ablauf jeder Einheit (in der App erst beim
   Antippen, wie bei den Coach-Karten). Vorher stand nur die erste Zeile der Anleitung da (Auftrag 51), den Rest musste man in der Einheit öffnen. */
function dayAblauf(ctx: EngineCtx, list: any[]): string {
  const parts = list.map(s => { const x = structureOf(s, ctx.profile, ctx.today); return x && x.parts.length ? `${shortTitle(s.title)}\n${structureText({ ...x, why: null })}` : ''; }).filter(Boolean);
  return parts.length ? '\n\n' + parts.join('\n\n') : '';
}
export const INTENTS: Intent[] = [
  // Auftrag 40 (Vorschlag 5): vorher „nicht verstanden“
  { id: 'overtrained', when: t => /\b(ue?bertrain\w*|overtrain\w*|zu viel trainiert)\b/.test(t.join(' ')), answer: ctx => overtrainedAnswer(ctx) },
  // Auftrag 43: Formverlust, Koffein, Schweißrate, Magen-Training, Eisen/Vitamin D
  { id: 'form-loss', when: t => has(t, ['unfitter', 'weniger fit', 'schlechter geworden', 'form verloren', 'fitness verloren', 'fitness gesunken', 'langsamer geworden', 'abgebaut', 'nicht mehr so fit']), answer: (ctx, _t, _r, x) => formLossAnswer(ctx, x) },
  { id: 'goal-path', when: t => (has(t, ['weg zum', 'wann kann ich', 'bereit fuer', 'reihenfolge', 'naechste stufe', 'mehrere jahre', 'langfristig']) && has(t, ['ironman', 'langdistanz', 'mitteldistanz', '70.3', 'marathon', 'olympisch', 'halbmarathon', 'ziel', 'triathlon'])), answer: ctx => { const g = mainGoal(ctx.goals, ctx.today); const type: any = g ? g.type : 'tri_long'; const steps = goalPath(type); const hint = pathHint(type, ctx.profile.experienceYears); return steps.length >= 2 ? `${hint || `Dein Weg: ${steps.map(s => s.name).join(' → ')}. Mit deiner Erfahrung passt das Ziel.`} ${steps.map(s => `${s.name}: ${s.note}`).join('; ')}.` : 'Für dein Ziel gibt es keine feste Stufenfolge. Steigere die Distanz Schritt für Schritt, etwa eine Saison je Stufe.'; } },
  { id: 'caffeine', when: t => has(t, ['koffein', 'kaffee', 'espresso', 'energydrink', 'cola']), answer: ctx => CAFFEINE(ctx) },
  { id: 'sweat', when: t => has(t, ['schwitze', 'schweiss', 'schweissrate', 'wie viel trinken', 'wieviel trinken', 'fluessigkeitsverlust']), answer: () => SWEAT },
  { id: 'gut', when: t => has(t, ['magen', 'uebelkeit', 'magenprobleme', 'magentraining', 'gels vertragen']), answer: () => GUT },
  // „eisen“ nur genau (Tippfehler-Toleranz machte aus „essen“ sonst „eisen“)
  { id: 'iron', when: t => t.includes('eisen') || t.some(x => x.startsWith('eisen')) || has(t, ['ferritin', 'vitamin d', 'immer muede', 'staendig muede', 'dauernd muede', 'seit wochen muede', 'blutwerte']), answer: ctx => IRON(ctx) },
  { id: 'fitness', when: t => { const j = t.join(' '); return /\bwie fit\b|\bwie gut in form\b|\b(meine|mein) (fitness|form|fitnessstand|fitnesslevel)\b|\bfitnessstand\b|\bfitnesslevel\b|\bin welcher form\b/.test(j) && !/\bheute\b|\bwieder fit\b/.test(j); }, answer: (ctx, _t, _r, x) => fitnessAnswer(ctx, x) },
  // Auftrag 39: „Wie viele Stunden trainiere ich diese Woche?“ – vorher antwortete der Coach mit dem heutigen Tag bzw. dem Ruhetag
  { id: 'week-hours', when: t => has(t, ['stunden', 'minuten', 'umfang', 'trainingszeit']) && has(t, ['woche', 'wochen']) && !has(t, ['letzte', 'letzten', 'vergangene', 'vergangenen', 'vorige']),
    answer: (ctx, t) => {
      const next = has(t, ['naechste', 'naechsten', 'kommende', 'kommenden']);
      const [mon] = C.weekRange(next ? C.addDays(ctx.today, 7) : ctx.today); const sun = C.addDays(mon, 6);
      const ses = C.planDays(weeksOf(ctx)).filter((d: any) => d.date >= mon && d.date <= sun).flatMap((d: any) => live(d, ctx).map((s: any) => ({ s, d: d.date })));
      const planned = ses.reduce((a: number, x: any) => a + (x.s.plannedMinutes || 0), 0);
      const stOf = (x: any) => ((ctx.state.sessions || {})[x.s.id] || {});
      const done = ses.filter((x: any) => stOf(x).completed);
      const doneMin = done.reduce((a: number, x: any) => { const m = parseFloat(String((stOf(x).metrics || {}).min ?? '').replace(',', '.')); return a + (Number.isFinite(m) && m > 0 ? m : x.s.plannedMinutes || 0); }, 0);
      const team = ses.filter((x: any) => x.s.sport === 'football').length;
      const head = `${next ? 'Nächste Woche' : 'Diese Woche'} (${fmtD(mon)} bis ${fmtD(sun)}): ${de(planned / 60, 1)} h geplant in ${ses.length} Einheit${ses.length === 1 ? '' : 'en'}${team ? ` (davon ${team}× Teamsport)` : ''}.`;
      return next || !ses.length ? head : `${head} Erledigt: ${done.length} Einheit${done.length === 1 ? '' : 'en'} mit ${de(doneMin / 60, 1)} h${done.length ? ' (ohne eingetragene Dauer zählt die geplante)' : ''}, offen ${ses.length - done.length}.`;
    } },
  // Auftrag 18: „Warum habe ich heute frei?“ – Grund aus dem Plan (Spiel, langer Tag, Wettkampf, Erholungswoche) und die Ruhetag-Regel
  { id: 'why-rest', when: t => has(t, ['warum', 'wieso', 'weshalb']) && has(t, ['frei', 'ruhetag', 'kein training', 'nichts geplant', 'pause', 'nichts']),
    answer: (ctx, _t, r0) => { const t0 = ctx.today; const d = /morgen/.test(String(r0 || '')) ? C.addDays(t0, 1) : t0;
      const r = restDayReason(weeksOf(ctx), d, ctx.profile, ctx.goals, t0);
      return r || `${d === t0 ? 'Heute' : 'Morgen'} ist Training geplant. Ruhetage sind fest im Plan: mindestens einer pro Woche${isMinor(ctx.profile, t0) ? ', für dich eher zwei' : ''}. ${KNOWLEDGE_REST}`; } },
  // Auftrag 18: Trainingsregeln erklären („Warum kein Koppellauf/Kraft/Tempo?“, „Welche Regeln gelten?“)
  { id: 'why-rule', when: t => (has(t, ['warum', 'wieso', 'weshalb']) && has(t, ['koppel', 'keine kraft', 'kuerzer', 'kein tempo', 'ohne tempo', 'kein intervall', 'keine intervalle', 'nur locker'])) || has(t, ['trainingsregeln', 'welche regeln', 'regeln der app']),
    answer: ctx => { const days = C.planDays(weeksOf(ctx)).filter((d: any) => d.date >= C.addDays(ctx.today, -1) && d.date <= C.addDays(ctx.today, 7));
      const n = days.flatMap((d: any) => live(d, ctx).filter((s: any) => s.ruleNote).map((s: any) => `${fmtD(d.date)} ${s.title}: ${s.ruleNote}`))[0];
      return { intent: 'why-rule', text: `${n ? n + ' ' : ''}Die App hält feste Trainingsregeln ein: mindestens ein Ruhetag pro Woche, nach einem langen Tag nur Lockeres, höchstens 2 harte Einheiten plus Spiel, nie zwei harte Tage hintereinander, in der Wettkampfwoche keine Kraft, nach dem Wettkampf erst locker. Alle Regeln mit Begründung: Mehr → Lexikon → Training verstehen.`, actions: [{ label: 'Training verstehen', kind: 'go', payload: 'lexikon' }] }; } },
  { id: 'healthy', when: t => has(t, ['wieder gesund', 'wieder fit', 'symptomfrei', 'nicht mehr krank', 'bin gesund']),
    answer: ctx => C.illnessAt(ctx.state.illnessPeriods, ctx.today) ? { intent: 'healthy', text: 'Schön! Soll ich die Krankheitsphase mit gestern beenden? Dann beginnt heute der Wiedereinstieg: die ersten Tage nur locker.', actions: [{ label: 'Ja, Krankheit beenden', kind: 'illness-end' }] } : 'Super, dann läuft der Plan normal weiter.' },
  { id: 'sick', when: t => has(t, ['krank', 'erkaeltet', 'erkaeltung', 'fieber', 'grippe', 'halsschmerzen', 'schnupfen', 'husten', 'corona', 'covid', 'infekt']) && !has(t, ['nicht mehr', 'wieder gesund']),
    answer: ctx => C.illnessAt(ctx.state.illnessPeriods, ctx.today) ? { intent: 'sick', text: 'Du bist schon als krank eingetragen. Schlafen, trinken, genug essen. Melde dich, wenn du 24 Stunden ohne Symptome bist, dann starten wir in Stufen.' }
      : { intent: 'sick', text: 'Das tut mir leid. Soll ich ab heute eine Krankheitsphase eintragen? Dann pausiert der Plan, und danach steigen wir in Stufen wieder ein. Bei Fieber gilt: kein Training.', actions: [{ label: 'Ja, Krankheit eintragen', kind: 'illness-start' }, { label: 'Nein, nur leicht angeschlagen', kind: 'say', payload: 'Ich bin müde' }] } },
  { id: 'pain', when: t => !!bodyIn(t) && has(t, ['schmerz', 'schmerzen', 'weh', 'zwickt', 'zieht', 'tut', 'verletzt', 'probleme', 'beschwerden', 'entzuendet']) || has(t, ['schmerzen', 'schmerz']) && !has(t, ['hals']),
    answer: (ctx, t) => { const b = bodyIn(t) || 'Schmerzen'; const note = `${b}: Beschwerden seit ${ctx.today.split('-').reverse().join('.')}`;
      const known = parseConsiderations([note])[0];
      return { intent: 'pain', text: `Danke, dass du es sagst. Bei Schmerzen über 2 von 10 lieber nichts Hartes, vor allem beim Laufen. Soll ich „${b}“ als Berücksichtigung eintragen? Dann plane ich die kommenden Wochen schonender (${known && known.effect ? known.effect : 'weniger Intensität'}). Wenn es nach ein paar Tagen nicht besser wird oder stärker wird: bitte ärztlich anschauen lassen.`,
        actions: [{ label: `${b} berücksichtigen`, kind: 'add-note', payload: note }, ...(easyToday(ctx).length ? [{ label: 'Heute nur locker', kind: 'adjust' as const, payload: easyToday(ctx) }] : [])] }; } },
  { id: 'no-time-day', when: (t, raw) => !!dayIn(t, '2000-01-03') && (has(t, ['keine zeit', 'verhindert', 'unterwegs', 'arbeiten', 'termin', 'nicht da']) || (has(t, ['kann', 'geht', 'schaffe', 'klappt', 'passt']) && has(t, ['nicht'])) || /keine zeit/.test(raw)),
    answer: (ctx, t) => { const d = dayIn(t, ctx.today)!; const r = clearDay(ctx, d); return r.adj.length ? { intent: 'no-time-day', text: r.text + ' Passt das?', actions: [{ label: 'Ja, so umplanen', kind: 'adjust', payload: r.adj }] } : r.text; } },
  { id: 'move-session', when: t => has(t, ['verschieb', 'verlege', 'schieb', 'tausch', 'lieber am', 'auf sonntag', 'auf samstag']) && (!!sportIn(t) || has(t, ['einheit', 'training'])),
    answer: (ctx, t) => {
      const sport = sportIn(t); const long = has(t, ['lang', 'langen', 'langer', 'lange']);
      const toDate = (() => { const i = t.findIndex(x => x === 'auf' || x === 'am' || x === 'nach'); return i >= 0 ? dayIn(t.slice(i + 1), ctx.today) : null; })();
      if (!toDate) return 'Auf welchen Tag soll ich sie verschieben? Schreib zum Beispiel „Verschieb den langen Lauf auf Sonntag“.';
      const w = weeksOf(ctx).find((x: any) => x.days.some((d: any) => d.date === toDate));
      const cands = (w ? w.days : []).filter((d: any) => d.date >= ctx.today && d.date !== toDate).flatMap((d: any) => live(d, ctx).map((s: any) => ({ s, date: d.date })))
        .filter(x => !ctx.state.sessions?.[x.s.id]?.completed && (!sport || x.s.sport === sport) && (!long || C.isLong(x.s) || /lang/i.test(x.s.title)) && !x.s.fixed && !x.s.race && !((ctx.state.sessions || {})[x.s.id] || {}).completed);
      const c = cands[0];
      if (!c) return `In der Woche von ${fmtD(toDate)} finde ich keine passende Einheit zum Verschieben.`;
      const g = gid();
      return { intent: 'move-session', text: `${c.s.title} von ${fmtD(c.date)} auf ${fmtD(toDate)} verschieben?`, actions: [{ label: 'Ja, verschieben', kind: 'adjust', payload: [{ id: `${g}-${c.s.id}`, group: g, type: 'move', sessionId: c.s.id, from: c.date, to: toDate, what: `${c.s.title} → ${fmtD(toDate)}`, reason: 'Wunsch im Coach-Chat' }] }] };
    } },
  { id: 'skip-today', when: t => has(t, ['ausfallen', 'faellt aus', 'kein training', 'keine lust', 'schaffe heute nicht', 'pause heute', 'heute frei']),
    answer: ctx => { const l = live(dayOf(ctx, ctx.today), ctx).filter((s: any) => !((ctx.state.sessions || {})[s.id] || {}).completed && !s.fixed && !s.race);
      if (!l.length) return 'Heute ist sowieso nichts mehr offen. Genieß den Tag!';
      const g = gid();
      return { intent: 'skip-today', text: `Kein Problem, ein Tag Pause schadet nicht. Soll ich ${joinDe(l.map(sessLine))} für heute streichen? Wichtige Einheiten verschiebe ich, wenn in den nächsten zwei Tagen Platz ist.`, actions: [{ label: 'Ja, heute streichen', kind: 'adjust', payload: l.map((s: any) => ({ id: `${g}-${s.id}`, group: g, type: 'cancel', sessionId: s.id, what: `${s.title} entfällt`, reason: 'Pause laut Coach-Chat' })) }, { label: 'Nur lockerer machen', kind: 'adjust', payload: easyToday(ctx) }] }; } },
  { id: 'tired', when: t => has(t, ['muede', 'erschoepft', 'kaputt', 'platt', 'ausgelaugt', 'schlapp', 'erledigt', 'schwere beine']),
    answer: ctx => { const facts = readinessFacts(ctx, ctx.today); const e = easyToday(ctx);
      return { intent: 'tired', text: `Müdigkeit ernst nehmen ist klug.${facts.length ? ' Deine Werte zeigen es auch: ' + joinDe(facts) + '.' : ''} ${e.length ? 'Ich kann die harte Einheit heute durch eine lockere ersetzen.' : 'Heute ist sowieso nichts Hartes geplant. Locker bleiben oder ganz pausieren ist beides okay.'}`, actions: e.length ? [{ label: 'Heute nur locker', kind: 'adjust', payload: e }] : [] }; } },
  { id: 'why-easy', when: t => has(t, ['warum', 'wieso', 'weshalb']) && has(t, ['locker', 'leicht', 'easy', 'ruhig', 'langsam', 'zone 2']), answer: (ctx, _t, _r, x) => answerQuick(ctx, 'why-easy', x) },
  { id: 'pace', when: t => has(t, ['welch', 'wie schnell', 'pace']) && has(t, ['tempo', 'pace', 'schnell']),
    answer: ctx => { const p = ctx.profile.thresholds.thresholdPaceRunSec; const m = (s: number) => mmssI(s);
      return `Locker (Zone 2) etwa ${m(p * 1.15)}-${m(p * 1.26)} pro km, an der Schwelle etwa ${m(p * 0.99)}-${m(p * 1.04)} pro km. Wichtiger als das Tempo ist das Gefühl: locker heißt, du kannst reden.`; } },
  { id: 'can-intervals', when: t => has(t, ['kann', 'darf', 'soll', 'koennte']) && has(t, ['intervall', 'intervalle', 'hart', 'intensiv', 'schnell', 'tempo', 'vollgas']),
    answer: ctx => { const R = readinessOf(ctx);
      const pain = C.painFlag(ctx.state, weeksOf(ctx), ctx.today);
      if (C.illnessAt(ctx.state.illnessPeriods, ctx.today) || C.returnStageActive(ctx.state.illnessPeriods, ctx.today)) return 'Heute nicht: nach oder während einer Krankheit gibt es zuerst nur lockere Einheiten.';
      if (pain) return `Lieber nicht: in deinen Notizen steht ${pain} über 2/10. Locker bewegen ist okay.`;
      if (R.level === 3) return 'Ohne Morgenwerte entscheide ich vorsichtig: wenn du dich frisch fühlst und gut geschlafen hast, ja, sonst locker. Trag kurz deine Werte ein, dann weiß ich mehr.';
      if (R.level === 0) return `Ja, deine Werte sind gut (Ampel grün, ${R.score}/100). Intervalle sind heute möglich, ausreichend aufwärmen.${isMinor(ctx.profile, ctx.today) && !ctx.planMeta.runIntervalsAllowed ? ' Lauf-Intervalle sind für dich aber noch nicht freigegeben, Rad oder Schwimmen gehen.' : ''}`;
      return `Heute lieber nicht: Ampel ${R.level === 1 ? 'gelb' : 'rot'} (${R.score}/100)${R.reasons.length ? ', ' + R.reasons.join(', ') : ''}. Locker bringt heute mehr.`; } },
  { id: 'when-intervals', when: t => has(t, ['wann']) && has(t, ['intervall', 'intervalle', 'hart', 'schnell']), answer: (ctx, _t, _r, x) => answerQuick(ctx, 'intervals', x) },
  { id: 'goal', when: t => has(t, ['ziel', 'schaffe ich', 'prognose', 'zielzeit', 'wettkampf']) && has(t, ['wie', 'schaffe', 'prognose', 'laeuft', 'stand', 'realistisch', 'zielzeit']), answer: (ctx, _t, _r, x) => answerQuick(ctx, 'goal', x) },
  { id: 'week', when: t => has(t, ['woche', 'wochenrueckblick']) && has(t, ['wie war', 'war', 'rueckblick', 'bilanz', 'zusammenfassung']), answer: (ctx, _t, _r, x) => answerQuick(ctx, 'week', x) },
  { id: 'improved', when: t => has(t, ['verbessert', 'besser geworden', 'fortschritt', 'fortschritte', 'entwicklung']), answer: (ctx, _t, _r, x) => answerQuick(ctx, 'improved', x) },
  { id: 'today', when: t => has(t, ['heute']) && has(t, ['was', 'steht', 'training', 'plan', 'mache', 'machen']),
    answer: ctx => { const l = live(dayOf(ctx, ctx.today), ctx); return l.length ? `Heute: ${joinDe(l.map(sessLine))}.${dayAblauf(ctx, l)}` : 'Heute ist Ruhetag. Erholung ist Teil des Trainings.'; } },
  { id: 'tomorrow', when: t => has(t, ['morgen']) && !has(t, ['guten']) && has(t, ['was', 'steht', 'training', 'plan', 'mache']),
    answer: ctx => { const d = C.addDays(ctx.today, 1); const l = live(dayOf(ctx, d), ctx); return l.length ? `Morgen: ${joinDe(l.map(sessLine))}.` : 'Morgen ist Ruhetag.'; } },
  { id: 'readiness', when: t => has(t, ['ampel', 'erholt', 'wie geht es mir', 'readiness', 'bereit', 'form heute']),
    answer: ctx => { const R = readinessOf(ctx);
      if (R.level === 3) return C.readinessLine(R);
      return `Ampel ${C.readinessLine(R).replace(/^Grün/, 'grün').replace(/^Gelb/, 'gelb').replace(/^Rot/, 'rot')}${R.personal ? '' : ' Dein persönlicher Normalbereich wird noch gelernt.'}`; } },
  { id: 'sleep', when: t => has(t, ['schlaf', 'geschlafen', 'schlafen']) && !has(t, ['wie viel schlaf brauche']),
    answer: ctx => { const p = (ctx.state.trend || []).filter((x: any) => x && x.sleepHours != null).slice(-7); const need = sleepNeed(ctx.profile, ctx.today);
      if (!p.length) return `Ich habe noch keine Schlafwerte. Du brauchst etwa ${de(need[0])}-${de(need[1])} h.`;
      const avg = p.reduce((a: number, x: any) => a + x.sleepHours, 0) / p.length;
      return `Letzte Nacht ${de(p[p.length - 1].sleepHours)} h, im Schnitt der letzten ${p.length} Nächte ${de(avg)} h. Dein Bedarf: ${de(need[0])}-${de(need[1])} h.${avg < need[0] ? ' Etwas mehr Schlaf würde dir helfen.' : ''}`; } },
  { id: 'sleep-need', when: t => has(t, ['wie viel schlaf', 'schlaf brauche', 'schlafbedarf']), answer: ctx => { const n = sleepNeed(ctx.profile, ctx.today); return `In deinem Alter etwa ${de(n[0])}-${de(n[1])} Stunden. Schlaf ist die wichtigste Erholung, wichtiger als jede Massage.`; } },
  { id: 'hrv', when: t => has(t, ['hfv', 'hrv', 'herzfrequenzvariabilitaet', 'variabilitaet']),
    answer: ctx => { const p = (ctx.state.trend || []).filter((x: any) => x && x.hrv).slice(-1)[0]; const b = C.baselineOf(ctx.state.trend, ctx.state.illnessPeriods, ctx.today, 'hrv', Math.log);
      return p ? `Deine HFV zuletzt: ${p.hrv} ms (${p.date.split('-').reverse().join('.')}).${b && b.n >= C.MIN_DAYS ? ` Normal sind bei dir etwa ${Math.round(Math.exp(b.mean))} ms.` : ' Deinen Normalbereich lerne ich noch.'} Höher als normal heißt meist: gut erholt.` : 'Ich habe noch keine HFV-Werte. Mit Uhr, Ring oder dem Apple-Health-Kurzbefehl kommen sie automatisch.'; } },
  { id: 'rhr', when: t => has(t, ['ruhepuls', 'ruheherzfrequenz']),
    answer: ctx => { const p = (ctx.state.trend || []).filter((x: any) => x && x.restingHR).slice(-1)[0]; const b = C.baselineOf(ctx.state.trend, ctx.state.illnessPeriods, ctx.today, 'restingHR');
      return p ? `Ruhepuls zuletzt ${p.restingHR}.${b && b.n >= C.MIN_DAYS ? ` Normal sind bei dir etwa ${Math.round(b.mean)}.` : ' Deinen Normalbereich lerne ich noch.'} 5 Schläge über normal sind ein Warnzeichen.` : 'Noch keine Ruhepuls-Werte.'; } },
  // Auftrag 40 (Vorschlag 6): Zonen je Sportart (vorher nur Laufen, auch bei Rad und Triathlon); genannte Sportart oder alle eigenen
  { id: 'zones', when: t => has(t, ['zone', 'zonen', 'pulsbereich', 'welcher puls', 'puls', 'wattbereich', 'watt']) && !has(t, ['ruhepuls', 'zone 2 ist', 'was ist zone']),
    answer: (ctx, t) => zonesAnswer(ctx, t) },
  { id: 'what-zone2', when: t => has(t, ['was ist', 'was bedeutet', 'erklaer']) && has(t, ['zone', 'grundlage', 'schwelle', 'rpe', 'hfv', 'ctl', 'tapering']),
    answer: (_c, t) => has(t, ['tapering']) ? 'Tapering heißt: vor dem Wettkampf weniger trainieren, aber kurz und knackig. So startest du frisch.' : has(t, ['rpe']) ? 'RPE ist dein Gefühl von 1 (ganz leicht) bis 10 (Maximum). 3-4 ist locker, 7-8 hart.' : has(t, ['ctl']) ? 'CTL ist deine Fitness aus den letzten etwa 6 Wochen Training, ATL die Müdigkeit der letzten Woche.' : has(t, ['schwelle']) ? 'Die Schwelle ist das Tempo, das du etwa eine Stunde halten kannst. Zone 4 liegt dort.' : 'Zone 2 ist locker: du kannst noch ganze Sätze sprechen. Dort entsteht die Grundlage, etwa 80 % deines Trainings.' },
  { id: 'nutrition', when: t => has(t, ['essen', 'ernaehrung', 'kalorien', 'kohlenhydrate', 'eiweiss', 'protein', 'hunger']) && !has(t, ['wettkampf', 'rennen']),
    answer: () => ({ intent: 'nutrition', text: 'Dein Bedarf für heute steht unter Mehr → Essen, passend zum Training. Grundregel: genug essen, Kohlenhydrate rund ums Training, Protein über den Tag verteilt.', actions: [{ label: 'Zu Essen', kind: 'go', payload: 'essen' }] }) },
  { id: 'race-fuel', when: t => has(t, ['verpflegung', 'gel', 'trinken']) && has(t, ['wettkampf', 'rennen', 'unterwegs', 'beim']), answer: () => ({ intent: 'race-fuel', text: 'Unter Mehr → Wettkampf steht dein Verpflegungsplan: wann wie viel Kohlenhydrate und Trinken. Nur Produkte, die du im Training getestet hast.', actions: [{ label: 'Zum Wettkampf-Modus', kind: 'go', payload: 'wettkampf' }] }) },
  { id: 'next-race', when: t => has(t, ['wann']) && has(t, ['wettkampf', 'rennen', 'ziel', 'triathlon', 'marathon', 'lauf']),
    answer: ctx => { const g = nextGoal(ctx.goals, ctx.today); if (!g) return 'Du hast noch kein Ziel mit Datum. Leg eins unter Mehr → Profil und Ziele an.';
      const n = Math.round((+new Date(g.date + 'T12:00:00Z') - +new Date(ctx.today + 'T12:00:00Z')) / 86400000); return `${g.name} ist am ${g.date!.split('-').reverse().join('.')}, in ${n} Tagen (Priorität ${g.priority}).`; } },
  { id: 'plan-why', when: t => has(t, ['warum', 'wieso']) && has(t, ['so oft', 'so viel', 'plan', 'aufgebaut', 'oft']),
    answer: ctx => ((ctx.planMeta && ctx.planMeta.explain) || []).join(' ') || 'Der Plan richtet sich nach deinem Hauptziel: erst Grundlage, dann Aufbau, dann wettkampfnah, vor dem Rennen weniger. Alle 3-4 Wochen eine Erholungswoche.' },
  { id: 'strength', when: t => has(t, ['kraft', 'krafttraining', 'uebungen', 'stabi']),
    answer: ctx => { const s = C.planDays(weeksOf(ctx)).filter((d: any) => d.date >= ctx.today).flatMap((d: any) => live(d, ctx).filter((x: any) => x.sport === 'strength').map((x: any) => ({ x, d: d.date })))[0];
      return s ? `Nächste Krafteinheit: ${fmtD(s.d)}. ${String(s.x.description || '').split('\n').slice(0, 5).join(' ')}` : 'Im Plan ist gerade keine Krafteinheit. Unter Mehr → Fragebogen kannst du Kraft mit Häufigkeit wählen.'; } },
  { id: 'swim-learn', when: t => has(t, ['kraulen', 'kraul']) && has(t, ['lernen', 'kann nicht', 'wie', 'atmen', 'atmung']),
    answer: () => 'Kraul lernst du in Stufen: Wassergewöhnung und Ausatmen ins Wasser, Beinschlag mit Brett, Technikübungen, dann kurze Strecken mit Pause und immer längere Stücke. Der Plan steigert erst, wenn die Stufe klappt. Ein Kurs oder eine Stunde mit Trainer hilft enorm.' },
  { id: 'test', when: t => has(t, ['test', 'schwellentest', 'ftp', 'css']) && !has(t, ['nachricht']),
    // Auftrag 39: nächster Test mit Datum aus dem Plan; geschätzte Werte mit Namen (vorher „Diese Werte sind noch geschätzt: 5.“)
    answer: ctx => {
      const next = C.planDays(weeksOf(ctx)).filter((d: any) => d.date >= ctx.today).flatMap((d: any) => live(d, ctx).filter((x: any) => !x.race && /test|Kraul-Check/i.test(x.title || '')).map((x: any) => ({ x, d: d.date })));
      const first = next.slice(0, 3);
      const when = first.length ? `Nächster Test: ${joinDe(first.map(n => `${n.x.title} am ${fmtD(n.d)}`))}.` : 'Im Plan steht gerade kein Test.';
      // nur Werte und Tests der gewählten Sportarten (vorher bekam eine reine Radfahrerin Lauf- und Schwimmtests genannt)
      const sp: string[] = ctx.profile.sports || [];
      const SP_OF: Record<string, string> = { lthrRun: 'run', thresholdPaceRunSec: 'run', lthrBike: 'bike', thresholdSpeedBikeKmh: 'bike', ftp: 'bike', cssSec: 'swim' };
      const keys = ((ctx.profile.thresholds.estimated || []) as string[]).filter(k => !SP_OF[k] || sp.includes(SP_OF[k]));
      const est = [...new Set(keys.map(k => EST_NAME[k]).filter(Boolean))];
      const how = [sp.includes('run') ? '30 min Laufen so schnell wie gleichmäßig möglich' : '', sp.includes('bike') ? '20 min Rad volle Leistung' : '', sp.includes('swim') ? '400 m und 200 m Kraul schnell' : ''].filter(Boolean);
      return est.length ? `${when} Noch geschätzt: ${joinDe(est)}.${how.length ? ` So geht der Test: ${joinDe(how)}.` : ''} Die App übernimmt die Werte automatisch; ändern kannst du sie unter Mehr → Zonen und Tests.`
        : `${when} Deine Zonen beruhen schon auf eigenen Werten. Ein neuer Test lohnt sich etwa alle 8 Wochen; ein A- oder B-Wettkampf zählt als Test seiner Sportart.`;
    } },
  { id: 'recovery-week', when: t => has(t, ['erholungswoche', 'ruhewoche', 'entlastungswoche']),
    answer: ctx => { const w = weeksOf(ctx).find((x: any) => x.isRecoveryWeek && x.endDate >= ctx.today); return w ? `Die nächste Erholungswoche beginnt am ${w.startDate.split('-').reverse().join('.')}.` : 'In den geplanten Wochen kommt keine Erholungswoche mehr, vor dem Wettkampf wird ohnehin reduziert.'; } },
  { id: 'too-hard', when: t => has(t, ['zu viel', 'zu hart', 'zu anstrengend', 'ueberfordert', 'zu schwer', 'schaffe das nicht']),
    answer: ctx => ({ intent: 'too-hard', text: 'Danke für die ehrliche Rückmeldung, das ist wichtig. Ich kann die Woche um 10 % leichter machen. Wenn es dauerhaft zu viel ist, stell unter Mehr → Profil die Stunden pro Woche niedriger.', actions: [{ label: 'Woche leichter machen', kind: 'adjust', payload: scaleWeek(ctx, 0.9) }] }) },
  { id: 'too-easy', when: t => has(t, ['zu leicht', 'zu wenig', 'mehr training', 'kann mehr', 'unterfordert']),
    answer: ctx => ({ intent: 'too-easy', text: 'Schön, dass es gut läuft! Mehr als 10 % pro Woche mehr ist aber riskant. Ich kann die Woche um 10 % schwerer machen.', actions: [{ label: 'Woche schwerer machen', kind: 'adjust', payload: scaleWeek(ctx, 1.1) }] }) },
  { id: 'heat', when: t => has(t, ['hitze', 'heiss', 'warm', 'sommer']), answer: () => 'Bei Hitze: früh morgens oder abends trainieren, 10-20 % langsamer, viel trinken (mit Salz bei langen Einheiten). Der Puls ist bei Hitze höher, das ist normal.' },
  { id: 'rain', when: t => has(t, ['regen', 'regnet', 'schlechtes wetter', 'gewitter', 'schnee', 'glatt']), answer: () => 'Bei Gewitter oder Glätte nicht raus. Rad geht auf der Rolle, Laufen auf dem Laufband. Eine Einheit verschieben ist auch okay: schreib einfach „Verschieb das Rad auf Samstag“.' },
  { id: 'travel', when: t => has(t, ['urlaub', 'reise', 'verreist', 'unterwegs', 'weg']), answer: () => 'Schreib mir pro Tag, an dem du keine Zeit hast, zum Beispiel „Am Mittwoch habe ich keine Zeit“. Dann plane ich die Woche um. Für längere Pausen: unter Mehr → Berücksichtigungen eintragen.' },
  { id: 'motivation', when: t => has(t, ['motivation', 'motiviert', 'lust']), answer: ctx => { const g = mainGoal(ctx.goals, ctx.today); return `Das kennt jeder. Fang mit 10 Minuten an, meistens wird es dann mehr. ${g ? `Denk an ${g.name}: jede Einheit bringt dich näher hin.` : ''} Und wenn wirklich nichts geht: ein Ruhetag ist auch Training.`; } },
  { id: 'extra', when: t => has(t, ['ich war', 'zusaetzlich', 'extra']) && !!sportIn(t), answer: () => ({ intent: 'extra', text: 'Stark! Trag die Einheit im Plan unter „Extra-Einheit eintragen“ ein oder lass sie von der Uhr kommen, dann zählt sie zur Belastung.', actions: [{ label: 'Zum Plan', kind: 'go', payload: 'plan' }] }) },
  { id: 'connect', when: t => has(t, ['verbinden', 'garmin', 'polar', 'coros', 'suunto', 'wahoo', 'oura', 'whoop', 'apple health', 'uhr', 'daten kommen']),
    answer: () => ({ intent: 'connect', text: 'Unter Mehr → Verbindungen verbindest du Uhr oder Ring. Garmin, COROS, Suunto und Wahoo gehen kostenlos über intervals.icu (3 Schritte), Apple Health über den Kurzbefehl oder HealthFit.', actions: [{ label: 'Zu den Verbindungen', kind: 'go', payload: 'verbindungen' }] }) },
  { id: 'weight', when: t => has(t, ['gewicht', 'abnehmen', 'zunehmen', 'wiegen']), answer: ctx => isMinor(ctx.profile, ctx.today) ? 'Gewichtsziele setze ich unter 18 nicht. Wichtig ist, genug zu essen, damit du wachsen und trainieren kannst.' : 'Beim Ausdauertraining zählt zuerst genug Energie. Wenn du abnehmen willst: höchstens langsam, nie an harten Tagen sparen und nicht vor wichtigen Rennen.' },
  { id: 'goal-change', when: t => has(t, ['neues ziel', 'ziel aendern', 'anderes ziel', 'ziel hinzufuegen']), answer: () => ({ intent: 'goal-change', text: 'Ziele änderst du unter Mehr → Profil und Ziele. Danach baue ich den Plan passend um.', actions: [{ label: 'Zu Profil und Ziele', kind: 'go', payload: 'profil' }] }) },
  { id: 'game', when: (t) => has(t, ['spiel', 'spieltag', 'turnier']), answer: ctx => ctx.profile.teamSport && !(ctx.profile.teamSport.gameDays || []).length ? `Bei ${ctx.profile.teamSport.name || 'deinem Teamsport'} sind keine Spiele eingetragen, deshalb plane ich keine Spieltage. Gibt es doch Spiele, trag sie unter Mehr → Profil (Fragebogen, Teil Teamsport) ein.` : ctx.profile.teamSport ? 'Spieltag zählt als harter Tag. Am Tag davor plane ich nichts Hartes, danach locker. 3-4 Stunden vorher eine große Kohlenhydrat-Mahlzeit.' : 'Wenn du Teamsport machst, trag ihn im Fragebogen ein (Teil Teamsport). Dann plane ich Training und Spiele mit ein.' },
  { id: 'longest', when: t => has(t, ['laengste', 'langste']) && has(t, ['einheit', 'lauf', 'fahrt', 'training']),
    answer: ctx => { const a = Object.values(ctx.state.activities || {}).filter((x: any) => x && !x.mergedInto) as any[]; if (!a.length) return 'Ich habe noch keine aufgezeichneten Einheiten.'; const l = a.sort((x, y) => (y.min || 0) - (x.min || 0))[0]; return `Deine längste Einheit: ${Math.round(l.min)} min ${({ run: 'Laufen', bike: 'Rad', swim: 'Schwimmen' } as any)[l.sport] || l.sport} am ${String(l.date).split('-').reverse().join('.')}.`; } },
  { id: 'greet', when: t => t.length <= 4 && has(t, ['hallo', 'hi', 'hey', 'moin', 'servus', 'guten morgen', 'guten abend', 'gruss']), answer: ctx => { const l = live(dayOf(ctx, ctx.today), ctx); return `Hallo! ${l.length ? `Heute steht ${joinDe(l.map(sessLine))} an.` : 'Heute ist Ruhetag.'} Was möchtest du wissen?`; } },
  { id: 'thanks', when: t => has(t, ['danke', 'merci', 'thx', 'super', 'cool', 'perfekt']) && t.length <= 6, answer: () => 'Gerne! Ich bin da, wenn du was brauchst.' },
  { id: 'help', when: t => has(t, ['hilfe', 'was kannst du', 'wie funktioniert', 'was geht', 'befehle']), answer: () => helpText() }
];

function helpText(): ChatReply {
  return { intent: 'help', text: 'Ich verstehe einfache Sätze rund um dein Training, zum Beispiel: warum heute locker ist, ob du Intervalle machen kannst, dass du krank bist oder Schmerzen hast, dass du an einem Tag keine Zeit hast, oder dass ich eine Einheit verschieben soll. Ich antworte mit deinen echten Daten.', suggestions: SUGGEST };
}
export const SUGGEST = ['Warum heute locker?', 'Kann ich heute Intervalle machen?', 'Wie läuft es mit meinem Ziel?', 'Ich habe am Mittwoch keine Zeit', 'Verschieb den langen Lauf auf Sonntag', 'Ich bin krank'];

/* Harte Einheiten heute → locker (wie bei gelber Ampel) */
function easyToday(ctx: EngineCtx): any[] {
  const g = gid();
  return live(dayOf(ctx, ctx.today), ctx).filter((s: any) => C.isHard(s) && !s.fixed && !s.race && !((ctx.state.sessions || {})[s.id] || {}).completed).map((s: any) => ({ id: `${g}-${s.id}`, group: g, type: 'modify', sessionId: s.id, set: { title: 'Locker statt: ' + s.title, zone: 'Zone 2', plannedMinutes: Math.min(45, s.plannedMinutes || 45), plannedKm: null, hard: false, spec: null, description: 'Auf deinen Wunsch locker in Zone 2 statt hart. Du kannst noch ganze Sätze sprechen.' }, what: `${s.title} → locker`, reason: 'Wunsch im Coach-Chat' }));
}
function scaleWeek(ctx: EngineCtx, f: number): any[] {
  const g = gid();
  const w = weeksOf(ctx).find((x: any) => x.days.some((d: any) => d.date === ctx.today)); if (!w) return [];
  return w.days.filter((d: any) => d.date >= ctx.today).flatMap((d: any) => live(d, ctx).filter((s: any) => !s.fixed && !s.race && !s.locked && !s.stage && s.plannedMinutes).map((s: any) => ({ id: `${g}-${s.id}`, group: g, type: 'modify', sessionId: s.id, set: { plannedMinutes: Math.max(10, Math.round(s.plannedMinutes * f / 5) * 5), ...(s.plannedKm ? { plannedKm: Math.round(s.plannedKm * f * 10) / 10 } : {}) }, what: `${s.title} ${f > 1 ? '+' : '−'}10 %`, reason: 'Wunsch im Coach-Chat' })));
}

/* Hauptfunktion: Text → Antwort */
export function understand(ctx: EngineCtx, text: string, extra: Extra = {}): ChatReply {
  const raw = String(text || '').slice(0, 500);
  const hits = checkMessage(raw, { minor: isMinor(ctx.profile, ctx.today) });
  if (hits.length) {
    const h = hits[0];
    if (h.flag === 'fever' && !C.illnessAt(ctx.state.illnessPeriods, ctx.today)) return { intent: 'sick', text: h.text + ' Soll ich ab heute eine Krankheitsphase eintragen?', actions: [{ label: 'Ja, Krankheit eintragen', kind: 'illness-start' }] };
    return { intent: 'safety', text: h.text };
  }
  const toks = norm(raw).split(' ').filter(Boolean);
  if (!toks.length) return helpText();
  const choice=trainingChoice(ctx,raw);if(choice)return choice;
  for (const it of INTENTS) {
    try {
      if (!it.when(toks, norm(raw))) continue;
      const a = it.answer(ctx, toks, norm(raw), extra);
      return typeof a === 'string' ? { intent: it.id, text: a } : a;
    } catch (e) { if (typeof process !== "undefined" && process.env && process.env.COACH_DEBUG) console.error("INTENT", it.id, e); /* nächste Absicht probieren */ }
  }
  return { intent: 'unknown', text: 'Das verstehe ich leider noch nicht. Ich kann Fragen zu Training, Erholung, Plan und Zielen beantworten und den Plan umstellen. Probier zum Beispiel einen dieser Sätze:', suggestions: SUGGEST };
}
void GOALS; void A;
/* Für die Gesprächsführung (shared/coach/dialog.ts) */
export { has, wordHit, dayIn, sportIn, bodyIn, weeksOf, dayOf, live, fmtD, sessLine, easyToday, helpText };

/** Alternative Sportarten beantworten, ohne die Frage in eine allgemeine Plananalyse umzudeuten. */
export function trainingChoice(ctx: EngineCtx, text: string): ChatReply | null {
 const raw=norm(text),toks=raw.split(' ');
 if(painMention(toks))return null;
 if(!/\boder\b/.test(raw)||!(/\bsoll\b|lieber|sinnvoller|besser/.test(raw)))return null;
 const sports=SPORT_WORDS.filter(([words])=>has(toks,words)).map(([,sport])=>sport);
 if(new Set(sports).size<2)return null;
 const date=dayIn(toks,ctx.today)||ctx.today;
 const reply=(text:string):ChatReply=>({intent:'sport-choice',text});
 if(C.illnessAt(ctx.state.illnessPeriods||[],date))return reply('Ich empfehle dir Pause: Für diesen Tag bist du als krank eingetragen.');
 const day=dayOf(ctx,date);if(!day)return reply(`Für ${fmtD(date)} liegt mir kein Plan vor. Wie fühlst du dich, und welches Training hast du zuletzt gemacht?`);
 const planned=live(day, ctx).filter((s:any)=>!(ctx.state.sessions?.[s.id]?.completed||ctx.state.sessions?.[s.id]?.skipped));
 if(!planned.length)return reply(`Am ${fmtD(date)} empfehle ich dir Ruhetag, wie geplant. Erholung hat hier Vorrang.`);
 const candidates=planned.filter((s:any)=>sports.includes(s.sport)&&(ctx.profile.sports||[]).includes(s.sport));
 if(!candidates.length)return reply(`Für ${fmtD(date)} steht ${joinDe(planned.map(sessLine))} im Plan. Möchtest du diese Einheit ersetzen, oder zusätzlich trainieren?`);
 const readiness=date===ctx.today?readinessOf(ctx):null;
 if(readiness?.level===2)return reply('Ich empfehle heute Pause oder ruhige Alltagsbewegung: Deine Trainingsampel ist rot.');
 const chosen=(readiness?.level===1?candidates.find((s:any)=>!C.isHard(s)):null)||candidates[0];
 const name=chosen.sport==='run'?'Laufen':chosen.sport==='swim'?'Schwimmen':chosen.sport==='bike'?'Radfahren':'Krafttraining';
 return reply(`Für ${fmtD(date)} empfehle ich ${name}: Dafür ist bereits ${sessLine(chosen)} vorgesehen.${readiness?.level===1?' Wegen der gelben Ampel nur locker.':date>ctx.today?' Beruecksichtige vorher noch deine Tagesform und eventuelle Beschwerden.':''}`);
}

/** Gemeinsame bestehende Schmerzerkennung fuer Dialog und Sportwahl. */
/* Auftrag 56 (6): verneint („ich hab doch keine Schmerzen“, „tut nicht weh“, „no pain“) ist keine Schmerz-Meldung */
export const painDenied = (toks: string[]): boolean => /\b(kein|keine|keinen|nicht|ohne|nix|no)\b( \w+){0,2} (schmerz\w*|weh|verletz\w*|beschwerden|pain|hurt\w*)\b/.test(toks.join(' '));
export function painMention(toks:string[]):boolean {if(painDenied(toks))return false;const body=bodyIn(toks);return !!((body && has(toks, ['schmerz', 'schmerzen', 'weh', 'zwickt', 'zieht', 'tut', 'verletzt', 'probleme', 'beschwerden', 'entzuendet', 'umgeknickt', 'gezerrt', 'zerrung'])) || has(toks, ['verletzt', 'verletzung', 'umgeknickt', 'zerrung', 'gezerrt', 'schmerzen', 'schmerz']));}
