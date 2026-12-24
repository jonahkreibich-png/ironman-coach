/* Neue Zonen in alle kommenden Einheiten übernehmen (Auftrag 9), für alle: Nach einem Test oder einem klaren Trend aus den Uhrdaten
   bekommen alle Einheiten ab morgen die neuen Puls-, Pace-, Watt- und Schwimm-Vorgaben (Bauplan neu gerechnet, Titel und Text passen).
   Der Coach zeigt an einem Beispiel vorher und nachher. */
import * as C from './core';
import * as W from './workouts';
import * as K from './keysessions';
import { paceCtx } from './plangen';
import { estimatesAt, legacyActivities, namedFromPlan, isTrendSrc } from './scores';
export { isTrendSrc };
import { speedTrend, bikeSpeedsOf, mainKind, BIKE_KIND_LABEL, hasWattMeter, type BikeKind } from './bikespeed';
import { mmss as mmssI } from './i18n'; // Auftrag 54: eine Stelle für Minuten:Sekunden (vorher „1:60“)

const mmss = (s: number) => mmssI(s);

/* Auftrag 52 (Fehlerart P5): Distanz mit einer älteren Rechnung gespeichert (z. B. Halbmarathon-Tempo vorher aus Zone 3, jetzt aus der
   Zieldistanz) – die Bausteine ergeben heute eine andere Distanz als die gespeicherte. Dann wird die Einheit auch ohne neue Zonen neu
   gebaut (gleicher Bauplan, nur Zahlen und Text neu gerechnet). Gleiche Grenze wie der Plan-Check (consistencyIssues). */
export function staleNumbers(x: any): boolean {
  if (!x || !x.spec || !Array.isArray(x.spec.steps) || !x.spec.steps.length || x.spec.sport !== x.sport || !['run', 'bike'].includes(x.sport)) return false;
  if (['team', 'game', 'race'].includes(x.spec.kind) || x.plannedKm == null) return false;
  let t: { km: number | null }; try { t = W.totals(x.spec); } catch (e) { return false; }
  return t.km != null && t.km > 0 && Math.abs(t.km - x.plannedKm) > 0.051;
}

export function refreshFuture(weeks: any[], profile: any, today: string, state?: any): { weeks: any[]; changed: number; example: string | null } {
  let changed = 0; let example: string | null = null;
  // Locks and edits live in adjustments, not necessarily in the unmodified base plan.
  const protectedIds = new Set<string>();
  // Auftrag 52 (P5): „gesperrt“ = fest eingeplant (Tag/Inhalt bleibt) – nur Zahlen nachrechnen darf man dort; „ruhend“ = nie anfassen
  const lockedSession = (s: any) => s && (s.fixed || s.locked || s.pinned || s.frozen);
  const doneSession = (s: any) => s && (s.race || s._done || s.completed || s.cancelled);
  const lockedIds = new Set<string>();
  // nur Zahlen und Text neu (gleicher Bauplan, gleiche Dauer); ändert der Bau etwas am Inhalt, bleibt die Einheit wie sie ist
  const renumber = (s: any) => {
    if (!staleNumbers(s)) return s;
    let b: any; try { b = W.build(s.spec); } catch (e) { return s; }
    if (Math.abs((b.plannedMinutes || 0) - (s.plannedMinutes || 0)) > 1 || b.spec.kind !== s.spec.kind || b.spec.steps.length !== s.spec.steps.length) return s;
    changed++;
    return { ...s, title: s.title === W.title(s.spec) ? b.title : s.title, description: b.description, plannedKm: b.plannedKm ?? s.plannedKm, spec: b.spec };
  };
  if (state) {
    C.planDays(C.applyAdjustments(weeks, state.adjustments || {})).forEach((d: any) => (d.sessions || []).forEach((s: any) => {
      // Auftrag 50: heute oder vorbei – nach dem Tag, an dem die Einheit wirklich liegt (auch nach Verschieben), nicht nach dem Basisplan
      if (doneSession(s) || state.sessions?.[s.id]?.completed || d.date <= today) protectedIds.add(s.id);
      else if (lockedSession(s)) lockedIds.add(s.id);
    }));
    for (const a of C.activeAdjustments(state.adjustments || {}) as any[]) {
      if (a.from_user && (a.sessionId || a.session?.id)) protectedIds.add(a.sessionId || a.session.id);
    }
  }
  const out = weeks.map((w: any) => ({ ...w, days: (w.days || []).map((d: any) => {
    if (d.date <= today) return d;
    return { ...d, sessions: (d.sessions || []).map((s: any) => {
      if (!s || !s.spec || doneSession(s) || protectedIds.has(s.id) || !['run', 'bike', 'swim'].includes(s.sport)) return s;
      // fest eingeplant: Bauplan, Dauer und Tag bleiben; nur eine mit älterer Rechnung gespeicherte Distanz (und der Text dazu) wird neu gerechnet
      if (lockedSession(s) || lockedIds.has(s.id)) return renumber(s);
      const old = s.spec.ctx || {};
      const ctx = { ...paceCtx(profile, !!old.indoor, old.bikeName ?? null, today), indoor: old.indoor, bikeName: old.bikeName };
      if (JSON.stringify({ ...old, indoor: undefined, bikeName: undefined }) === JSON.stringify({ ...ctx, indoor: undefined, bikeName: undefined })) return renumber(s);
      let spec = { ...s.spec, ctx };
      // Schwimmen (Auftrag 17): mit der eigenen Pace neu auf die geplante Dauer bringen (weniger Meter statt längerer Einheit)
      if (s.sport === 'swim' && s.plannedMinutes && W.totals(spec).min > s.plannedMinutes + 3) spec = K.fitSwim(JSON.parse(JSON.stringify(spec)), s.plannedMinutes);
      const b = W.build(spec);
      changed++;
      if (!example && (s.hard || /Schwelle|Sweet|Intervall|Tempo/i.test(s.title || ''))) {
        const z = Math.max(...spec.steps.filter((x: any) => x.part === 'main').map((x: any) => x.zone || 2));
        const before = W.intensity(s.spec, z), after = W.intensity(spec, z);
        if (before !== after) example = `${b.title} (${d.date.slice(8)}.${d.date.slice(5, 7)}.): vorher ${before.replace(/^Z\d: /, '')}, jetzt ${after.replace(/^Z\d: /, '')}`;
      }
      return { ...s, title: s.title === W.title(s.spec) ? b.title : s.title, description: b.description, plannedKm: b.plannedKm ?? s.plannedKm, ...(s.sport === 'swim' ? { plannedMinutes: b.plannedMinutes } : {}), spec: b.spec };
    }) };
  }) }));
  return { weeks: out, changed, example };
}

/* Auftrag 21: Auch Anpassungen (z. B. neue Schwimm-Stufe) tragen einen eigenen Bauplan. Wurden sie vor einer Tempo- oder Zonenänderung
   gebaut, zeigten sie weiter die alten Vorgaben (Jonah: Profil 2:25/100 m, Einheit 2:50/100 m). Diese Funktion rechnet die Vorgaben aller
   kommenden, automatisch erstellten Anpassungen mit dem aktuellen Profil neu. Eigene Änderungen der Person bleiben unberührt.
   Liefert nur die geänderten Anpassungen (gleiche Id), idempotent. */
export function refreshAdjustments(weeks: any[], adjustments: any, profile: any, today: string): any[] {
  const dateOf: Record<string, string> = {};
  C.planDays(weeks || []).forEach((d: any) => (d.sessions || []).forEach((s: any) => { dateOf[s.id] = d.date; }));
  // Auftrag 50: der Tag, an dem die Einheit wirklich liegt (nach Verschieben): eine auf heute vorgezogene Einheit bleibt, wie sie ist
  C.planDays(C.applyAdjustments(weeks || [], adjustments || {})).forEach((d: any) => (d.sessions || []).forEach((s: any) => { if (s && s.id && (!dateOf[s.id] || d.date < dateOf[s.id])) dateOf[s.id] = d.date; }));
  const out: any[] = [];
  for (const a of C.activeAdjustments(adjustments || {}) as any[]) {
    const set = a && a.set; const date = a.toDate || dateOf[a.sessionId];
    if (!set || !set.spec || a.from_user || !date || date <= today) continue;
    const sport = set.spec.sport; if (!['run', 'bike', 'swim'].includes(sport)) continue;
    const old = set.spec.ctx || {};
    const ctx = { ...old, ...paceCtx(profile, !!old.indoor, old.bikeName ?? null, today), indoor: old.indoor, bikeName: old.bikeName, ...(sport === 'swim' ? {} : { gear: old.gear }) };
    const same = JSON.stringify(old) === JSON.stringify(ctx);
    // Auftrag 52 (P5): gleiche Zonen, aber Distanz mit älterer Rechnung gespeichert → nur Zahlen und Text neu
    if (same && !staleNumbers({ ...set, sport: set.sport || sport })) continue;
    let spec = same ? set.spec : { ...set.spec, ctx };
    if (sport === 'swim' && set.plannedMinutes && W.totals(spec).min > set.plannedMinutes + 3) spec = K.fitSwim(JSON.parse(JSON.stringify(spec)), set.plannedMinutes);
    const b = W.build(spec);
    out.push({ ...a, set: { ...set, title: set.title === W.title(set.spec) ? b.title : set.title, description: b.description, plannedKm: b.plannedKm ?? set.plannedKm ?? null, ...(sport === 'swim' ? { plannedMinutes: b.plannedMinutes } : {}), spec: b.spec, zone: b.zone ?? set.zone } });
  }
  return out;
}

/** aufgezeichnete Einheiten (mit Namen aus dem Plan) und alte Einträge */
const recordedActs = (state: any, weeks: any[], profile: any): any[] => [...namedFromPlan(state, weeks, C.recordedActivities(state)), ...legacyActivities(state, weeks, profile)];
/** Schätzungen aus den aufgezeichneten Einheiten (eine Stelle für Trend-Schwellen und den Coach, Auftrag 56); null ohne Einheiten */
export function estimatesFor(state: any, weeks: any[], profile: any, goal: any, today: string, acts: any[] = recordedActs(state, weeks, profile)): any {
  if (!acts.length) return null;
  try { return estimatesAt({ today, activities: acts, trend: state.trend || [], illness: state.illnessPeriods || [], profile, goal }, today); } catch (e) { return null; }
}

/* Auftrag 57: eine Schwelle je Sportart. Der Wert im Profil ist die Schwelle für Plan, Einheiten, Zonen, Prognose, Coach und Scores.
   Tests setzen ihn sofort (shared/fields). Ohne Test folgt er der Schätzung aus den Einheiten (Scores-Filter): höchstens einmal pro Woche,
   ab 1,5 % Abweichung, je Schritt höchstens 3 % (Begrenzung pro Woche); Lauf nur mit mindestens einem harten Lauf in 6 Wochen (Tempolauf,
   Intervalle mit Pace). Vorher: alle 3 Wochen und erst ab 3 % – Plan rechnete mit 5:39/km, die Prognose mit 5:22/km.
   Damit sich die Schätzung nicht selbst verstärkt (sie startet beim Profil-Wert), merkt sich der erste automatische Schritt den Wert davor
   als Anker (thresholds.anchor); die Schätzung startet dann dort (shared/scores anchored). */
export const THR_STEP = { min: 0.015, max: 0.03, days: 7 };
/** nächster Wert: Richtung Schätzung, höchstens 3 %; null = bleibt */
export function thresholdStep(cur: number, est: number): number | null {
  if (!(cur > 0) || !(est > 0)) return null;
  const d = est / cur - 1;
  if (Math.abs(d) < THR_STEP.min || Math.abs(d) > 0.25) return null;
  return cur * (1 + Math.max(-THR_STEP.max, Math.min(THR_STEP.max, d)));
}
export function trendThresholds(state: any, weeks: any[], profile: any, goal: any, today: string): { thresholds: Record<string, any>; settings: Record<string, any>; text: string } | null {
  const th = profile.thresholds || {};
  if (th.trendAt && th.trendAt > C.addDays(today, -THR_STEP.days)) return null;
  const acts = recordedActs(state, weeks, profile);
  const est: any = estimatesFor(state, weeks, profile, goal, today, acts);
  if (!est) return null;
  const ok = (cur: number, nu: number, lowerIsBetter: boolean) => { const d = lowerIsBetter ? (cur - nu) / cur : (nu - cur) / cur; return (d >= 0.03 && d <= 0.10) || (d <= -0.05 && d >= -0.10); };
  const t: Record<string, any> = {}, s: Record<string, any> = {}; const parts: string[] = [];
  // Auftrag 47: Zahl, Bedeutung und Vergleich
  const gain = (cur: number, nu: number, lowerIsBetter: boolean) => { const p = Math.round((lowerIsBetter ? cur / nu - 1 : nu / cur - 1) * 100); return p ? ` (${Math.abs(p)} % ${p > 0 ? (lowerIsBetter ? 'schneller' : 'mehr') : (lowerIsBetter ? 'langsamer' : 'weniger')})` : ''; };
  const hardRuns = (est.runBasis && est.runBasis.hardN) || 0;
  if (est.nRun >= 4 && hardRuns >= 1 && est.runThrSpeed && th.thresholdPaceRunSec) {
    const nu = thresholdStep(th.thresholdPaceRunSec, 1000 / est.runThrSpeed); const pace = nu ? Math.round(nu) : null;
    if (pace && pace !== th.thresholdPaceRunSec) { t.thresholdPaceRunSec = pace; s.thresholdPaceRunSec = pace; parts.push(`Lauf-Schwelle ${mmss(th.thresholdPaceRunSec)} → ${mmss(pace)}/km${gain(th.thresholdPaceRunSec, pace, true)}`); }
  }
  if (hasWattMeter(profile) && est.nBike >= 4 && est.ftp && th.ftp) { const nu = thresholdStep(th.ftp, est.ftp); if (nu && Math.round(nu) !== th.ftp) { t.ftp = Math.round(nu); parts.push(`FTP (Rad-Schwelle) ${th.ftp} → ${t.ftp} W${gain(th.ftp, t.ftp, false)}`); } }
  // CSS braucht 400 m Kraul am Stück: beim Kraul-Lernen keine automatische Nachführung (Technik-Stücke verfälschen die Pace)
  if (est.nSwim >= 4 && est.swimCss && th.cssSec && (est.swimContM || 0) >= 400) { const nu = thresholdStep(th.cssSec, est.swimCss); if (nu && Math.round(nu) !== th.cssSec) { t.cssSec = Math.round(nu); parts.push(`Schwimm-Schwelle (CSS) ${mmss(th.cssSec)} → ${mmss(t.cssSec)}/100 m${gain(th.cssSec, t.cssSec, true)}`); } }
  // Auftrag 12: Schwellen-Geschwindigkeit je Rad aus lockeren, flachen Fahrten (mindestens 3 je Rad)
  if (th.lthrBike > 0 && (profile.sports || []).includes('bike')) {
    const cur = bikeSpeedsOf(profile); const tr = speedTrend(acts, th.lthrBike, profile, today, C.addDays);
    const speeds: Record<string, number> = { ...(th.bikeSpeeds || {}) };
    (Object.keys(tr) as BikeKind[]).forEach(k => {
      const nu = tr[k]!.kmh, old = cur[k];
      if (ok(old, nu, false) || (!cur.measured[k] && Math.abs(nu / old - 1) >= 0.03 && Math.abs(nu / old - 1) <= 0.15)) {
        speeds[k] = nu; parts.push(`Schwellen-Tempo ${BIKE_KIND_LABEL[k]} ${String(old).replace('.', ',')} → ${String(nu).replace('.', ',')} km/h`);
        if (k === mainKind(profile)) { t.thresholdSpeedBikeKmh = nu; s.thresholdSpeedBikeKmh = nu; }
      }
    });
    if (JSON.stringify(speeds) !== JSON.stringify(th.bikeSpeeds || {})) t.bikeSpeeds = speeds;
  }
  if (!parts.length) return null;
  // Auftrag 35: Herkunft und Datum je Wert
  const origin = { ...(th.origin || {}) }; const anchor = { ...(th.anchor || {}) };
  Object.keys(t).forEach(k => {
    // Auftrag 57: Anker = letzter Wert aus Test, eigener Eingabe oder Fragebogen (nicht aus einem automatischen Schritt)
    if (!isTrendSrc((th.origin || {})[k]) && th[k] > 0) anchor[k] = { v: th[k], at: ((th.origin || {})[k] || {}).at || null };
    origin[k] = { src: k === 'thresholdPaceRunSec' ? 'aus deinen harten Läufen' : 'Trend aus deinen Einheiten', at: today };
  });
  // Auftrag 46: übernommene Werte sind nicht mehr „geschätzt“ (sonst überschreibt withEstimates sie wieder)
  const estimated = (th.estimated || []).filter((k: string) => !(k in t));
  return { thresholds: { ...t, estimated, origin, anchor, trendAt: today, source: `Trend aus deinen Einheiten (${today.slice(8)}.${today.slice(5, 7)}.)` }, settings: s, text: `Deine Einheiten der letzten Wochen zeigen eine Veränderung: ${parts.join(', ')}.` };
}
