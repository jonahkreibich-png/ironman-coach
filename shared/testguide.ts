/* Auftrag 49: Test-Einheiten verständlich – EINE Beschreibung je Test-Art für Anleitung („So läuft der Test“), Ablauf (Test-Teile mit
   eigenen Ergebnis-Feldern), Kopf („Test“ statt Zone), Ergebnis-Karte und die Mitteilung am Vortag.
   Vorher stand der Test nur als Notiz in Klammern an einem Schritt mit festem Soll („50 m Kraul … ((a) Kraul so weit wie möglich …)“) und
   die Ergebnis-Felder lagen ohne Bezug unter „Gesamtwerte“. Die Teile werden aus Art und Reihenfolge der Schritte erkannt, damit auch
   schon geplante Tests (alte Bausteine) richtig erscheinen. Ohne Abhängigkeit von core.ts bzw. workouts.ts (nur Typen). */
import type { Spec, Step } from './workouts';

export type TestKey = 'swim.check' | 'swim.css' | 'swim.t30' | 'run.30' | 'run.5k' | 'bike.20' | 'bike.2x8' | 'bike.ramp';
export interface TestField { key: string; label: string; unit?: string; kind: 'num' | 'pace'; ph?: string }
export interface TestPart {
  letter: string;
  /** Index des Schritts in spec.steps */
  step: number;
  /** kurzer Name („Kraul am Stück“) */
  name: string;
  /** Soll ohne festen Wert („max. am Stück“, „400 m auf Zeit“) */
  size: string;
  /** offen: so weit bzw. so lange wie möglich (kein fester Soll-Wert) */
  open: boolean;
  /** ein Satz: was tun */
  todo: string;
  /** ein Satz: was merken bzw. eintragen */
  note: string;
  fields: TestField[];
}
export interface TestGuide { key: TestKey; sport: 'run' | 'bike' | 'swim'; name: string; parts: TestPart[]; after: string }

/** Test-Art einer Einheit (null: kein Test bzw. Wettkampf) */
export function testKeyOf(s: any): TestKey | null {
  const spec: Spec | null = s && s.spec; if (!s || s.race || !spec || !Array.isArray(spec.steps)) return null;
  const t = String(s.title || spec.title || '');
  if (spec.kind !== 'test') return null;
  const tk = String(spec.testKind || ''); const sport = spec.sport || s.sport;
  if (sport === 'swim') return /Kraul-Check/.test(t) ? 'swim.check' : tk === 't30' || /T30/.test(t) ? 'swim.t30' : 'swim.css';
  if (sport === 'run') return tk === '5k' || /5 km/.test(t) ? 'run.5k' : 'run.30';
  if (sport === 'bike') return tk === '2x8' || /2\s*[×x]\s*8/.test(t) ? 'bike.2x8' : tk === 'ramp' || /Rampe/i.test(t) ? 'bike.ramp' : 'bike.20';
  return null;
}
export const isTestUnit = (s: any) => testKeyOf(s) != null;

const NAME: Record<TestKey, string> = { 'swim.check': 'Schwimmtest: Kraul-Check', 'swim.css': 'Schwimmtest 400/200 m', 'swim.t30': 'Schwimmtest T30', 'run.30': 'Lauftest 30 min', 'run.5k': 'Lauftest 5 km', 'bike.20': 'Radtest 20 min', 'bike.2x8': 'Radtest 2 × 8 min', 'bike.ramp': 'Rampentest Rad' };
const F = (key: string, label: string, unit: string | undefined, kind: 'num' | 'pace', ph?: string): TestField => ({ key, label, ...(unit ? { unit } : {}), kind, ...(ph ? { ph } : {}) });

export function testGuide(s: any): TestGuide | null {
  const key = testKeyOf(s); if (!key) return null;
  const spec: Spec = s.spec; const steps: Step[] = spec.steps;
  const mains = steps.map((x, i) => ({ x, i })).filter(o => o.x && o.x.part === 'main');
  const find = (f: (x: Step) => boolean, skip: number[] = []) => { const o = mains.find(m => f(m.x) && !skip.includes(m.i)); return o ? o.i : -1; };
  const parts: TestPart[] = [];
  const add = (step: number, p: Omit<TestPart, 'letter' | 'step'>) => { if (step >= 0) parts.push({ letter: String.fromCharCode(65 + parts.length), step, ...p }); };
  const sport = (spec.sport || s.sport) as 'run' | 'bike' | 'swim';
  if (key === 'swim.check') {
    // im 50-m-Becken werden kurze Kraul-Stücke zu „halbe Bahn Kraul, Rest Brust“ (mode mixed)
    const crawlish = (x: Step) => ['crawl', 'mixed', 'pull'].includes(x.mode || 'crawl');
    const a = find(x => crawlish(x) && (x.reps || 1) === 1);
    const b = find(x => crawlish(x) && (x.reps || 1) > 1 && (x.zone || 2) >= 3, [a]);
    const c = find(x => x.mode === 'breast' && (x.m || 0) === 200 && (x.zone || 2) >= 3);
    add(a, { name: 'Kraul am Stück', size: 'max. am Stück', open: true, todo: 'Kraul so weit wie möglich am Stück, ruhig atmen.', note: 'Strecke merken.', fields: [F('longestCrawl', 'Wie weit am Stück?', 'm', 'num', '75')] });
    const n = b >= 0 ? steps[b].reps || 4 : 4;
    add(b, { name: `${n}×25 m Kraul`, size: `${n}×25 m auf Zeit`, open: false, todo: 'Locker-zügig kraulen, nach jeder Bahn kurz Pause.', note: 'Zeit und Züge pro Bahn merken.', fields: [F('crawl25', 'Ø Zeit für eine 25-m-Bahn', undefined, 'pace', '0:35'), F('spl', 'Züge pro Bahn', undefined, 'num', '22')] });
    add(c, { name: '200 m Brust', size: '200 m auf Zeit', open: false, todo: 'Brust zügig und gleichmäßig.', note: 'Zeit merken.', fields: [F('breast200', 'Zeit für die ganzen 200 m', 'min', 'pace', '4:30')] });
  } else if (key === 'swim.css') {
    const a = find(x => (x.m || 0) === 400); const b = find(x => (x.m || 0) === 200, [a]);
    add(a, { name: '400 m Kraul', size: '400 m auf Zeit', open: false, todo: 'So schnell, wie du 400 m gleichmäßig schaffst.', note: 'Zeit merken.', fields: [F('css400', 'Zeit für die ganzen 400 m', 'min', 'pace', '8:30')] });
    add(b, { name: '200 m Kraul', size: '200 m auf Zeit', open: false, todo: 'Nach 5 min Pause noch einmal voll.', note: 'Zeit merken.', fields: [F('css200', 'Zeit für die ganzen 200 m', 'min', 'pace', '4:05')] });
  } else if (key === 'swim.t30') {
    add(find(x => !!x.m), { name: '30 min Kraul', size: 'max. in 30 min', open: true, todo: 'So weit wie möglich am Stück, gleichmäßig.', note: 'Bahnen zählen.', fields: [F('t30m', 'Meter in 30 min', 'm', 'num', '1500')] });
  } else if (key === 'run.30') {
    add(find(x => !!x.min), { name: '30 min auf Tempo', size: '30 min so schnell wie gleichmäßig möglich', open: true, todo: 'So schnell, wie du 30 min gleichmäßig halten kannst, ruhig anfangen.', note: 'Bei Start und Ende die Runden-Taste drücken.', fields: [F('testPace', 'Ø Pace der 30 min', '/km', 'pace', '5:30'), F('testHr', 'Ø Puls der letzten 20 min', 'bpm', 'num', '165')] });
  } else if (key === 'run.5k') {
    add(find(x => !!x.min), { name: '5 km auf Zeit', size: '5 km so schnell wie möglich', open: true, todo: 'So schnell, wie du 5 km gleichmäßig schaffst.', note: 'Pace und Ø Puls der 5 km merken.', fields: [F('testPace', 'Ø Pace der 5 km', '/km', 'pace', '5:10'), F('testHr', 'Ø Puls der 5 km', 'bpm', 'num', '170')] });
  } else if (key === 'bike.20') {
    const a = find(x => (x.min || 0) >= 15 && (x.zone || 2) >= 4);
    const out = !(spec.ctx && spec.ctx.indoor);
    add(a, { name: '20 min auf Tempo', size: '20 min so hart wie gleichmäßig möglich', open: true, todo: 'So hart, wie du 20 min gleichmäßig halten kannst, ruhig anfangen.', note: 'Bei Start und Ende die Runden-Taste drücken.', fields: [F('testPower', 'Ø Watt der 20 min (falls gemessen)', 'W', 'num', '220'), F('testHr', 'Ø Puls der 20 min', 'bpm', 'num', '160'), ...(out ? [F('testSpeed', 'Ø Tempo der 20 min (nur flach)', 'km/h', 'num', '30')] : [])] });
  } else if (key === 'bike.2x8') {
    add(find(x => (x.reps || 1) >= 2), { name: '2×8 min hart', size: '2×8 min so hart wie gleichmäßig möglich', open: true, todo: 'Zwei Stücke so hart wie gleichmäßig möglich, 10 min locker dazwischen.', note: 'Watt beider Stücke und Puls im zweiten merken.', fields: [F('testPower', 'Ø Watt beider Stücke', 'W', 'num', '240'), F('testHr', 'Ø Puls im zweiten Stück', 'bpm', 'num', '165')] });
  } else if (key === 'bike.ramp') {
    add(find(x => !!x.min), { name: 'Rampe bis zum Ende', size: 'bis es nicht mehr geht', open: true, todo: 'Jede Minute etwa 20 W mehr, bis du die Trittfrequenz nicht mehr hältst.', note: 'Watt der letzten vollen Minute merken.', fields: [F('testPower', 'Watt der letzten vollen Minute', 'W', 'num', '300')] });
  }
  if (!parts.length) return null;
  return { key, sport, name: NAME[key], parts, after: 'Danach die Werte im Ablauf eintragen. Die App rechnet daraus deine Zonen.' };
}
/** Auftrag 52 (1b): Was am Ergebnis eines offenen Test-Teils hängt, ist vorher nur geschätzt – Summe der Einheit als „ca.“.
    dist: Strecke offen (Kraul so weit wie möglich, T30, Lauf 30 min); time: Dauer offen (5 km auf Zeit, Rampe bis zum Ende). */
export function openTotals(s: any): { dist: boolean; time: boolean } {
  const g = testGuide(s); if (!g) return { dist: false, time: false };
  const open = g.parts.some(p => p.open);
  return { dist: open && (g.key === 'swim.check' || g.key === 'swim.t30' || g.key === 'run.30'), time: open && (g.key === 'swim.check' || g.key === 'run.5k' || g.key === 'bike.ramp') };
}
/** Test-Teil zu einem Schritt (gleiches Objekt bzw. gleicher Index) */
export function testPartOf(s: any, step: Step | number): TestPart | null {
  const g = testGuide(s); if (!g) return null;
  const i = typeof step === 'number' ? step : (s.spec.steps as Step[]).indexOf(step);
  return g.parts.find(p => p.step === i) || null;
}
/** Zeile der Anleitung für einen Test-Teil: „Test A · Kraul am Stück (max. am Stück): Kraul so weit wie möglich am Stück, ruhig atmen. Strecke merken.“ */
export function testPartLine(p: TestPart): string {
  return `Test ${p.letter} · ${p.size}: ${p.todo} ${p.note}`;
}
/** Kurzfassung für den Vortag („Morgen Test: so geht's“) – eine Kernaussage, die Teile in einem Satz */
export function testEveText(s: any): { title: string; body: string } | null {
  const g = testGuide(s); if (!g) return null;
  const parts = g.parts.map(p => `${p.letter}: ${p.size}`).join(', ');
  return { title: `Morgen Test: ${g.name.replace(/^Schwimmtest: /, '')}`, body: `So geht's: ${parts}. Ausgeruht hingehen, danach die Werte im Ablauf eintragen.` };
}
/** alle Ergebnis-Felder eines Tests (für „nicht noch einmal unter Gesamtwerte“) */
export function testFieldKeys(s: any): string[] {
  const g = testGuide(s); return g ? [...new Set(g.parts.flatMap(p => p.fields.map(f => f.key)))] : [];
}
