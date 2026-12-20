/* Auftrag 56 (6): Dialog-Prüfer. Jeder geführte Ablauf (Schmerz, krank, Ziel ändern, Woche leichter, Urlaub, Einheit verschieben …)
   mit vielen echten Formulierungen: Ja, Nein, Rücknahme, Themenwechsel, Unklares, Tippfehler, Umgangssprache, Englisch.
   Geprüft wird: keine Endlosschleife, keine wiederholte Frage, richtige Daten, Plan-Änderungen nur nach Zustimmung und rückgängig machbar.
   Der Prüfer benutzt nur converse/applyOps (wie die App) – so lässt er sich auch gegen den alten Stand laufen (vorher/nachher). */
import { world, type World } from './chat-world';
import * as C from '../../shared/core';

/** wie die App: Nachricht der Person und Antwort des Coaches landen im Verlauf, angewendete Aktionen tragen „Rückgängig“ */
export function say(W: World, text: string): any {
  const at = Date.now() + (W as any)._k++ * 1000;
  const u = { id: `msg-u-${at}`, at, date: W.today, kind: 'user', from: 'user', text };
  const before = W.undos.length;
  const r = W.say(text);
  const m: any = { id: `msg-a-${at}`, at: at + 1, date: W.today, kind: 'answer', from: 'coach', chat: true, intent: r.intent, text: r.text, options: r.options || [] };
  if (W.undos.length > before) { const u2 = W.undos[W.undos.length - 1]; if (u2 && ((u2.adj || []).length || (u2.illness || []).length || (u2.rules || []).length || u2.trendNote || u2.illnessEnd || u2.injury || u2.goal || u2.note)) m.undo = u2; }
  W.state.coachMsgs[u.id] = u; W.state.coachMsgs[m.id] = m;
  return r;
}
export function fresh(id = 'erfahren-md-marathon'): World { const W = world(id); (W as any)._k = 0; return W; }
/** Fingerabdruck der Daten, die ein Ablauf ändern darf */
export function snap(W: World): string {
  const adj = Object.values(W.state.adjustments || {}).filter((a: any) => a && !a.undone).map((a: any) => a.id).sort();
  return JSON.stringify({ adj, ill: (W.state.illnessPeriods || []).map((p: any) => [p.start, p.end]), rules: (W.profile.rules || []).map((r: any) => r.id).sort(), trend: (W.state.trend || []).map((t: any) => t.illness || ''), goals: Object.keys(W.goals).sort() });
}
const PAIN_Q = /wo tut es weh|wie stark sind die schmerzen/i;
const RETRACT_OK = /zurückgenommen|abgebrochen|bleibt wie er war|nichts eingetragen|gut zu hören|schön zu hören|lasse alles/i;

/* Rücknahme-Formulierungen (Deutsch, Tippfehler, Umgangssprache, Englisch) */
export const RETRACT = ['ich bin gesund', 'keine schmerzen', 'ich hab doch keine schmerzen', 'war ein versehen', 'War ein Versehen', 'aus versehen gedrückt', 'ausversehen',
  'versehntlich gedrückt', 'doch nicht', 'alles gut', 'vergiss es', 'vergis es', 'abbrechen', 'abrechen', 'stopp', 'stop', 'sorry, falscher Knopf', 'verdrückt', 'vertippt',
  'mir gehts gut', 'mir geht’s gut', "mir geht's gut", 'passt schon', 'nix', 'alles okay', 'kein schmerz', 'tut nicht weh', 'bin doch nicht krank', 'keine schmerzn',
  'oops wrong button', 'never mind', 'no pain', 'I am fine', 'cancel', 'rückgängig', 'nimm das zurück', 'hoppla', 'alles fit', 'nicht verletzt'];
/* Abbruch für Abläufe ohne Gesundheit */
export const CANCEL = ['abbrechen', 'vergiss es', 'doch nicht', 'stopp', 'abrechen', 'never mind', 'cancel', 'war ein versehen', 'nimm das zurück', 'lass es'];
/* Unklares, das zu keiner Frage passt */
export const NONSENSE = ['blau', 'banane', 'hmm', 'asdf', 'lol', '???', 'keine ahnung was du meinst'];

export interface Check { flow: string; text: string; ok: boolean; why: string }

export function runDialogChecks(): Check[] {
  const out: Check[] = [];
  const check = (flow: string, text: string, f: () => string | null) => { let why: string | null; try { why = f(); } catch (e: any) { why = 'Fehler: ' + String(e && e.message || e); } out.push({ flow, text, ok: !why, why: why || '' }); };

  // 1) Jonahs echter Verlauf (19.12.)
  check('echt-jonah', 'Ich habe Schmerzen → ich hab doch keine schmerzen → mir geht’s gut', () => {
    const W = fresh(); const s0 = snap(W);
    say(W, 'Ich habe Schmerzen');
    const r1 = say(W, 'ich hab doch keine schmerzen');
    if (PAIN_Q.test(r1.text) || /danke, dass du es sagst/i.test(r1.text)) return 'fragt weiter nach Schmerzen: ' + r1.text;
    if (!RETRACT_OK.test(r1.text)) return 'keine Bestätigung: ' + r1.text;
    const r2 = say(W, 'mir geht’s gut');
    if (PAIN_Q.test(r2.text) || r2.intent === 'unknown' || /nicht genau verstanden/.test(r2.text)) return 'Antwort auf „mir geht’s gut“: ' + r2.text;
    return snap(W) === s0 ? null : 'Daten geändert';
  });

  // 2) Schmerz: Rücknahme in jedem Schritt (Wo? / Wie stark? / Vorschlag)
  for (const stage of ['wo', 'stark', 'vorschlag'] as const) for (const t of RETRACT) check('schmerz-' + stage, t, () => {
    const W = fresh(); const s0 = snap(W);
    say(W, 'Ich habe Schmerzen');
    if (stage !== 'wo') say(W, 'Knie');
    if (stage === 'vorschlag') say(W, 'mittel');
    if (snap(W) !== s0) return 'vor der Zustimmung geändert';
    const r = say(W, t);
    if (PAIN_Q.test(r.text)) return 'fragt erneut: ' + r.text;
    if (W.dialog.pending) return 'Ablauf läuft weiter: ' + r.text;
    if (!RETRACT_OK.test(r.text)) return 'keine kurze Bestätigung: ' + r.text;
    const r2 = say(W, 'mir geht es gut');
    if (PAIN_Q.test(r2.text)) return 'fragt danach wieder: ' + r2.text;
    return snap(W) === s0 ? null : 'Daten geändert';
  });

  // 3) krank: Rücknahme vor dem Eintragen
  for (const t of RETRACT) check('krank-frage', t, () => {
    const W = fresh(); const s0 = snap(W);
    const r0 = say(W, 'Ich bin krank');
    if (!W.dialog.pending) return 'keine Rückfrage: ' + r0.text;
    if (snap(W) !== s0) return 'vor der Zustimmung geändert';
    const r = say(W, t);
    if (W.dialog.pending) return 'Ablauf läuft weiter: ' + r.text;
    if (!RETRACT_OK.test(r.text)) return 'keine Bestätigung: ' + r.text;
    return snap(W) === s0 ? null : 'Krankheit trotzdem eingetragen';
  });

  // 4) krank und schon eingetragen: Rücknahme mit Vorschau, danach wie vorher
  for (const t of ['war ein versehen', 'War ein Versehen', 'aus versehen', 'ich bin doch gesund', 'bin gar nicht krank', 'rückgängig', 'nimm das zurück', 'oops wrong button', 'versehntlich']) check('krank-eingetragen', t, () => {
    const W = fresh(); const s0 = snap(W);
    say(W, 'Ich bin krank'); say(W, 'ja');
    if (!(W.state.illnessPeriods || []).length) return 'nicht eingetragen';
    const r = say(W, t);
    if (!/krankheitsphase/i.test(r.text)) return 'Vorschau fehlt: ' + r.text;
    if (snap(W) === s0) return 'ohne Zustimmung zurückgenommen';
    const r2 = say(W, 'ja');
    if (!/zurückgenommen/.test(r2.text)) return 'keine Bestätigung: ' + r2.text;
    return snap(W) === s0 ? null : 'nicht wie vorher: ' + snap(W);
  });
  // „Nein, so lassen“ nach der Vorschau lässt alles eingetragen
  check('krank-eingetragen', 'Versehen → nein', () => {
    const W = fresh(); say(W, 'Ich bin krank'); say(W, 'ja'); const s1 = snap(W);
    say(W, 'war ein versehen'); const r = say(W, 'nein');
    if (W.dialog.pending) return 'Frage bleibt offen: ' + r.text;
    return snap(W) === s1 ? null : 'trotz Nein geändert';
  });
  // Knopf auf Heute („Ich bin krank“ direkt eingetragen) → „War ein Versehen“
  check('krank-knopf', 'Knopf „Ich bin krank“ → War ein Versehen → ja', () => {
    const W = fresh(); const s0 = snap(W);
    const res = W.run([{ op: 'illness-start', date: W.today }]);
    const at = Date.now(); W.state.coachMsgs['msg-h-' + at] = { id: 'msg-h-' + at, at, date: W.today, kind: 'answer', from: 'coach', intent: 'health', text: 'Krankheitsphase eingetragen.', undo: res.undo };
    const r = say(W, 'War ein Versehen');
    if (!/krankheitsphase/i.test(r.text)) return 'Vorschau fehlt: ' + r.text;
    say(W, 'ja');
    return snap(W) === s0 ? null : 'nicht wie vorher';
  });
  // Schmerz schon übernommen → „ich hab doch keine Schmerzen“ → Vorschau → ja → wie vorher
  check('schmerz-eingetragen', 'Knie mittel ja → doch keine Schmerzen → ja', () => {
    const W = fresh(); const s0 = snap(W);
    say(W, 'Mein Knie tut weh'); say(W, 'mittel'); say(W, 'ja');
    if (snap(W) === s0) return 'nicht eingetragen';
    const r = say(W, 'ich hab doch keine schmerzen');
    if (W.dialog.pending?.kind !== 'confirm') return 'keine Vorschau: ' + r.text;
    say(W, 'ja');
    return snap(W) === s0 ? null : 'nicht wie vorher: ' + snap(W);
  });

  // 5) andere Abläufe: Abbruch in jeder Form
  const FLOWS: [string, (W: World) => string | null][] = [
    ['urlaub', () => 'Ich habe Urlaub'],
    ['ziel', () => 'Ich will einen Marathon laufen'],
    ['woche-leichter', () => 'Mach die Woche leichter'],
    ['keine-zeit', () => 'Ich habe keine Zeit'],
    ['verschieben', W => { const x = W.sessions(C.addDays(W.today, 1)).find((s: any) => s.sport === 'run'); return x ? 'Verschieb den Lauf am ' + ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'][new Date(x.date + 'T12:00:00Z').getUTCDay()] : null; }],
    ['kuerzer', () => 'Mach die Einheit heute kürzer'],
  ];
  for (const [name, first] of FLOWS) for (const t of CANCEL) check('abbruch-' + name, t, () => {
    const W = fresh(); const s0 = snap(W); const q = first(W); if (!q) return null;
    const r0 = say(W, q);
    if (!W.dialog.pending) return null; // ohne Rückfrage nichts abzubrechen
    if (snap(W) !== s0) return 'vor der Zustimmung geändert: ' + r0.text;
    const r = say(W, t);
    if (W.dialog.pending) return 'Ablauf läuft weiter: ' + r.text;
    return snap(W) === s0 ? null : 'Daten geändert';
  });

  // 6) unpassende Antworten: keine Wiederholung, keine Endlosschleife
  for (const [name, first] of [['schmerz', () => 'Ich habe Schmerzen'], ['urlaub', () => 'Ich habe Urlaub'], ['krank', () => 'Ich bin krank'], ['woche-leichter', () => 'Mach die Woche leichter']] as [string, () => string][]) for (const t of NONSENSE) check('unpassend-' + name, t, () => {
    const W = fresh(); const s0 = snap(W);
    const r0 = say(W, first());
    const texts = [r0.text];
    for (let i = 0; i < 4; i++) texts.push(say(W, t).text);
    for (let i = 1; i < texts.length; i++) if (texts[i] === texts[i - 1]) return 'wiederholt: ' + texts[i];
    if (texts.slice(1).some(x => PAIN_Q.test(x))) return 'fragt dieselbe Frage erneut';
    if (W.dialog.pending) return 'Frage nach 4 unpassenden Antworten noch offen';
    return snap(W) === s0 ? null : 'Daten geändert';
  });

  // 7) Themenwechsel mitten im Ablauf: Frage wird beantwortet, alter Ablauf endet
  for (const t of ['Was steht morgen an?', 'Wie war meine Woche?', 'Was mache ich morgen?', 'Wie läuft es mit meinem Ziel?']) check('themenwechsel', t, () => {
    const W = fresh(); const s0 = snap(W);
    say(W, 'Ich habe Schmerzen'); const r = say(W, t);
    if (PAIN_Q.test(r.text)) return 'fragt weiter nach Schmerzen: ' + r.text;
    if (r.intent === 'mismatch') return 'als unpassend gewertet: ' + r.text;
    return snap(W) === s0 ? null : 'Daten geändert';
  });

  // 8) Zustimmung in vielen Formen: erst dann geändert, danach rückgängig machbar
  for (const yes of ['ja', 'Ja, übernehmen', 'jo', 'passt', 'ok', 'yes', 'gerne', 'jup', 'mach']) check('zustimmung', yes, () => {
    const W = fresh(); const s0 = snap(W);
    say(W, 'Mein Knie tut weh'); say(W, 'leicht');
    if (snap(W) !== s0) return 'vor der Zustimmung geändert';
    say(W, yes);
    if (snap(W) === s0) return 'nicht übernommen';
    W.undo();
    return snap(W) === s0 ? null : 'Rückgängig unvollständig';
  });
  // „Nein“ in vielen Formen
  for (const no of ['nein', 'nee', 'ne', 'no', 'lieber nicht', 'noe']) check('ablehnung', no, () => {
    const W = fresh(); const s0 = snap(W);
    say(W, 'Mein Knie tut weh'); say(W, 'leicht'); const r = say(W, no);
    if (W.dialog.pending) return 'Frage bleibt offen: ' + r.text;
    return snap(W) === s0 ? null : 'trotz Nein geändert';
  });
  return out;
}
