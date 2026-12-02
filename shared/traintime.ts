/* Auftrag 46, Punkt 6: Passt die angegebene Trainingszeit bzw. das Morgen-Zeitfenster zu den Aufzeichnungen? Gemeinsam für Mitteilungen (Server)
   und die einmalige Nachfrage auf Heute (App). „Nie“ heißt: ab 8 Aufzeichnungen in 8 Wochen höchstens jede zehnte in dem Zeitraum. */
import { localParts } from './tz';
import { addDays } from './core';

export type TimeSlot = 'morning' | 'noon' | 'evening';
const IN: Record<TimeSlot, (m: number) => boolean> = { morning: m => m < 9 * 60, noon: m => m >= 10 * 60 && m < 15 * 60, evening: m => m >= 16 * 60 };
export const SLOT_NAME: Record<TimeSlot, string> = { morning: 'morgens', noon: 'mittags', evening: 'abends' };
function starts(state: any, today: string): { m: number; dow: number }[] {
  const from = addDays(today, -56); const out: { m: number; dow: number }[] = [];
  for (const a of Object.values((state && state.activities) || {}) as any[]) {
    if (!a || !a.startMs || !a.date || a.mergedInto || a.date < from || a.date > today) continue;
    const p = localParts(a.startMs); out.push({ m: p.hour * 60 + p.minute, dow: new Date(a.date + 'T12:00:00Z').getUTCDay() });
  }
  return out;
}
/** true = die Aufzeichnungen widersprechen der Angabe (dow: nur dieser Wochentag, ab 4 Aufzeichnungen) */
export function slotContradicted(state: any, today: string, slot: TimeSlot, dow?: number): boolean {
  const all = starts(state, today); const day = dow == null ? [] : all.filter(x => x.dow === dow);
  const l = day.length >= 4 ? day : all; if (l.length < (l === day ? 4 : 8)) return false;
  return l.filter(x => IN[slot](x.m)).length <= l.length * 0.1;
}
/** ausdrücklich beantwortete übliche Trainingszeit (alte Antworten auf „Mitteilungen eher …“ zählen nicht) */
export function statedSlot(p: any, dow: number): TimeSlot | null {
  const v = (p && p.trainTimes && p.trainTimes[dow]) || (p && p.timeOfDayAt ? p.timeOfDay : '');
  return v === 'morning' || v === 'noon' || v === 'evening' ? v : null;
}
/** einmalige Nachfrage: Angabe passt nicht zu den Aufzeichnungen bzw. das Morgen-Zeitfenster wird nie genutzt */
export function timeQuestion(p: any, state: any, today: string): { kind: 'slot' | 'morning'; text: string } | null {
  if (!p) return null; const asked = p.timeAsked || {};
  if (!asked.morning && p.morning && (p.morning.days || []).length && slotContradicted(state, today, 'morning')) return { kind: 'morning', text: `Im Plan steht Training ${p.morning.label || 'am Morgen'}. Laut deinen Aufzeichnungen trainierst du fast nie vor 9 Uhr. Das Morgen-Zeitfenster entfernen?` };
  const g = p.timeOfDayAt ? p.timeOfDay : '';
  if (!asked.slot && g && slotContradicted(state, today, g)) return { kind: 'slot', text: `Du hast angegeben, dass du meistens ${SLOT_NAME[g as TimeSlot]} trainierst. Deine Aufzeichnungen sagen etwas anderes. Trainingszeit ändern?` };
  return null;
}
/** Morgen-Zeitfenster entfernen: auch feste Morgen-Plätze im Wochenaufbau (sonst plant der Plan weiter „Rad am Morgen“) */
export function removeMorning(p: any): any {
  const wp = p.weekPattern && Array.isArray(p.weekPattern.slots) ? { ...p.weekPattern, slots: p.weekPattern.slots.filter((s: any) => !s.am) } : p.weekPattern;
  return { ...p, morning: null, weekPattern: wp, timeAsked: { ...(p.timeAsked || {}), morning: true } };
}
