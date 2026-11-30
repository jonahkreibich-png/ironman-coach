/* Auftrag 44: kurzer Gesundheits-Check nach dem PAR-Q (Physical Activity Readiness Questionnaire, Fassung PAR-Q+ 2023).
   Statt einer Ja/Nein-Frage („gesundheitliche Einschränkungen?“) sieben kurze Fragen. Ein Ja heißt nicht „kein Sport“, sondern:
   vor dem Start ärztlich abklären, der Plan startet vorsichtiger (profile.medicalCaution: Aufbau 2+1 mit +8 %, höchstens
   eine harte Einheit pro Woche, Erholungswoche alle 3 Wochen – dieselben Regeln wie bisher bei „gesundheitliche Einschränkungen: ja“).
   Quelle: PAR-Q+ Collaboration (Warburton et al.), eparmedx.com. */
import type { HealthKey } from './profile';

export const HEALTH_QUESTIONS: { key: HealthKey; q: string; short: string; onlyF?: boolean }[] = [
  { key: 'heart', q: 'Hat dir eine Ärztin oder ein Arzt gesagt, dass du ein Herzproblem hast?', short: 'Herz' },
  { key: 'chest', q: 'Hast du Schmerzen in der Brust – in Ruhe, im Alltag oder beim Sport?', short: 'Brustschmerz' },
  { key: 'dizzy', q: 'Ist dir in den letzten 12 Monaten schwindelig geworden, sodass du das Gleichgewicht verloren hast, oder warst du ohnmächtig?', short: 'Schwindel/Ohnmacht' },
  { key: 'bp', q: 'Hast du hohen Blutdruck (behandelt oder nicht)?', short: 'Blutdruck' },
  { key: 'meds', q: 'Nimmst du regelmäßig Medikamente wegen einer Erkrankung (z. B. Herz, Blutdruck, Asthma, Diabetes)?', short: 'Medikamente' },
  { key: 'joints', q: 'Hast du ein Knochen-, Gelenk- oder Rückenproblem, das durch mehr Bewegung schlimmer werden könnte?', short: 'Gelenke' },
  { key: 'pregnant', q: 'Bist du schwanger oder hast du in den letzten 6 Monaten ein Kind bekommen?', short: 'Schwangerschaft', onlyF: true }
];
export const HEALTH_KEYS = HEALTH_QUESTIONS.map(x => x.key);

/* Antworten (Fragebogen: hq_heart … true/false) → Profil-Feld */
export function healthFromAnswers(a: Record<string, any>): Partial<Record<HealthKey, boolean>> | null {
  const out: Partial<Record<HealthKey, boolean>> = {}; let any = false;
  for (const k of HEALTH_KEYS) { const v = a['hq_' + k]; if (v === true || v === false) { out[k] = v; any = true; } }
  return any ? out : null;
}
export const healthYes = (h?: Partial<Record<HealthKey, boolean>> | null): HealthKey[] => HEALTH_KEYS.filter(k => !!(h && h[k]));
/* „Herz, Blutdruck“ – nur die Ja-Antworten */
export function healthText(h?: Partial<Record<HealthKey, boolean>> | null): string {
  return healthYes(h).map(k => HEALTH_QUESTIONS.find(x => x.key === k)!.short).join(', ');
}
/* Freundlicher Hinweis bei mindestens einem Ja */
export function healthAdvice(h?: Partial<Record<HealthKey, boolean>> | null): string | null {
  const y = healthYes(h); if (!y.length) return null;
  const urgent = y.includes('chest') || y.includes('dizzy');
  return `Danke für deine ehrlichen Antworten (${healthText(h)}). Bitte lass vor dem Start ärztlich abklären, welches Training für dich passt${urgent ? ' – bei Brustschmerz oder Schwindel bitte bald und vor harten Einheiten' : ''}. Bis dahin startet der Plan besonders vorsichtig: langsamer Aufbau, höchstens eine harte Einheit pro Woche, öfter Erholung.${y.includes('pregnant') ? ' In der Schwangerschaft gilt: nur locker bis mittel, keine Belastung „bis an die Grenze“, Rückenlage nach dem 4. Monat meiden.' : ''}`;
}
