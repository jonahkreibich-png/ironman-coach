/* Auftrag 48: EINE Feldliste je Sportart für alle Teile einer Einheit – Aufwärmen, Hauptteil, Sätze bzw. Wiederholungen, Ausklang;
   geplante und Extra-Einheiten. Vorher gab es zwei Listen mit verschiedenen Feldern (Wiederholungen: IV_FIELDS in intervalsui.ts mit
   Schrittfrequenz, RPE, Notiz; Abschnitte: SEC_FIELDS in sections.ts ohne diese) und verschiedener Reihenfolge (Laufen Dauer → Strecke → Pace,
   Schwimmen Strecke → Dauer → Pace).
   Reihenfolge überall: Strecke → Pace bzw. Tempo → Dauer (wird berechnet, zwei von drei reichen, in alle Richtungen), danach Puls bzw. Watt.
   „more“ = unter „Weitere Werte“ zum Aufklappen. Nur Werte, die die App zeigt bzw. auswertet: sie fließen in die Gesamtwerte der Einheit
   (shared/sections totalsFromSections) und damit in Coach, Bewertung und Belastung; Schrittfrequenz der Intervalle bewertet der Coach.
   Geprüft wird jedes Feld mit derselben Regel wie das gleichnamige Gesamtfeld (shared/validate checkField). */
import { checkField, parseInput, sessionInputSpec } from './validate';
import { IV_LAGEN, IV_DRILLS, IV_GEAR, IV_TERRAIN, ivLimit } from './intervals';

export type PartSport = 'run' | 'bike' | 'swim';
export type PartScope = 'iv' | 'sec';
export interface PartField {
  /** logischer Name (gleich für beide Listen) */ id: string;
  label: string;
  /** Schlüssel in einer Wiederholung (metrics.intervals) bzw. einem Abschnitt (metrics.sections) */ iv: string; sec: string;
  /** Einheit je Liste (Wiederholung: Dauer min:s, Abschnitt: min) */ unitIv?: string; unitSec?: string;
  kind: 'dist' | 'pace' | 'dur' | 'num' | 'text' | 'select';
  /** gleichnamiges Gesamtfeld der Einheit (Prüfung, Anzeige, Summe) */ total?: string;
  more?: boolean;
  options?: [string, string][];
}
const D = (sport: PartSport): PartField => sport === 'swim'
  ? { id: 'dist', label: 'Strecke', iv: 'm', sec: 'meters', unitIv: 'm', unitSec: 'm', kind: 'dist' }
  : { id: 'dist', label: 'Strecke', iv: 'm', sec: 'km', unitIv: sport === 'bike' ? 'km' : 'm', unitSec: 'km', kind: 'dist' };
const DUR: PartField = { id: 'dur', label: 'Dauer', iv: 'sec', sec: 'min', unitIv: 'min:s', unitSec: 'min', kind: 'dur' };
const f = (id: string, label: string, unit: string | undefined, kind: PartField['kind'], more = false, total?: string, extra: Partial<PartField> = {}): PartField =>
  ({ id, label, iv: id, sec: id, unitIv: unit, unitSec: unit, kind, more, ...(total ? { total } : {}), ...extra });
const HR = f('hr', 'Ø Puls', 'bpm', 'num', false, 'hr');
const MAXHR = (more = true) => f('maxHr', 'max. Puls', 'bpm', 'num', more, 'maxHr');
const RPE = f('rpe', 'Anstrengung (RPE 1-10)', undefined, 'num', true);
const NOTE = f('note', 'Notiz', undefined, 'text', true);

export const PART_FIELDS: Record<PartSport, PartField[]> = {
  run: [D('run'), f('pace', 'Pace', '/km', 'pace'), DUR, HR,
    MAXHR(), f('cad', 'Schrittfrequenz', 'spm', 'num', true, 'cadence'), f('strideLen', 'Schrittlänge', 'cm', 'num', true, 'strideLen'),
    f('gct', 'Bodenkontakt', 'ms', 'num', true, 'gct'), f('power', 'Watt', 'W', 'num', true, 'power'), f('ascent', 'Höhenmeter', 'm', 'num', true, 'ascent'), RPE,
    f('terrain', 'Untergrund', undefined, 'select', true, undefined, { options: IV_TERRAIN.run }), NOTE],
  bike: [D('bike'), f('speed', 'Tempo', 'km/h', 'num'), DUR, f('power', 'Ø Watt', 'W', 'num', false, 'power'), HR,
    f('np', 'NP (Normalized Power)', 'W', 'num', true, 'np'), f('cad', 'Trittfrequenz', 'rpm', 'num', true, 'cadence'), f('ascent', 'Höhenmeter', 'm', 'num', true, 'ascent'), MAXHR(), RPE, NOTE],
  swim: [D('swim'), f('pace100', 'Pace', '/100 m', 'pace'), DUR,
    f('spl', 'Züge pro Bahn', undefined, 'num', true, 'spl'), f('swolf', 'SWOLF', undefined, 'num', true, 'swolf'),
    f('stroke', 'Lage', undefined, 'select', true, undefined, { options: IV_LAGEN }), f('drill', 'Übung', undefined, 'select', true, undefined, { options: IV_DRILLS }), f('gear', 'Hilfsmittel', undefined, 'select', true, undefined, { options: IV_GEAR }), { ...HR, more: true }, MAXHR(), RPE, NOTE]
};
export const partFields = (sport: string): PartField[] => (PART_FIELDS as any)[sport] || [];
/** Abschnitte: Lage nur beim Schwimmen; Wiederholungen haben Lage, Hilfsmittel, Art, Untergrund und Zone als eigene Auswahl (intervalsui) */
export const fieldsFor = (sport: string, scope: PartScope): PartField[] => partFields(sport).filter(x => !(scope === 'iv' && ['stroke', 'drill', 'gear', 'terrain'].includes(x.id)));
/** Zusatzwerte (alles außer Strecke, Pace/Tempo, Dauer, Puls, Watt) – gelten als Ist-Werte einer Zeile */
export const EXTRA_KEYS = ['strideLen', 'gct', 'ascent', 'np', 'swolf'];

/** Auftrag 51: Grenzen eines Zusatz-Zahlenfelds – genau die, mit denen readExtra liest (für Tastatur, ±-Knopf und Feld-Prüfer) */
export function partNumLim(sport: string, pf: PartField): { min: number; max: number; int?: boolean } | null {
  if (pf.kind !== 'num') return null;
  if (pf.id === 'rpe') return { min: 1, max: 10, int: true };
  if (pf.total) { const s = sessionInputSpec(sport, pf.total); return s ? { min: s.min, max: s.max, int: s.int } : null; }
  const lim = ivLimit(pf.iv, sport) || [0, 1e6]; return { min: lim[0], max: lim[1] };
}
/** Zusatzwert lesen (Zahl, Text, Auswahl). Strecke, Pace und Dauer prüfen weiter die bisherigen Leser der Listen. */
export function readExtra(sport: string, pf: PartField, raw: string): { ok: true; v: any } | { ok: false; msg: string } {
  const v = String(raw ?? '').trim(); if (!v) return { ok: true, v: null };
  if (pf.kind === 'text') return { ok: true, v: v.slice(0, 200) };
  if (pf.kind === 'select') return (pf.options || []).some(o => o[0] === v) ? { ok: true, v } : { ok: false, msg: 'Bitte aus der Liste wählen.' };
  if (pf.id === 'rpe') { const r = parseInput({ label: 'Anstrengung', min: 1, max: 10, int: true }, v); return r.ok ? { ok: true, v: r.value } : { ok: false, msg: r.msg! }; }
  if (pf.total) { const c = checkField(sport as any, pf.total, v); if (!c.ok) return { ok: false, msg: c.msg! }; const n = Number(String(c.value).replace(',', '.')); return { ok: true, v: c.value === '' ? null : Number.isFinite(n) ? n : c.value }; }
  const lim = ivLimit(pf.iv, sport) || [0, 1e6];
  const r = parseInput({ label: pf.label, unit: pf.unitIv, min: lim[0], max: lim[1] }, v);
  return r.ok ? { ok: true, v: r.value } : { ok: false, msg: r.msg! };
}
