/* Auftrag 57 (6): liest einen Wochen-Zähler-Satz zurück (Prüfer für die ganze Art „Zähler widersprüchlich“, C2):
   geplant = geschafft + offen + ausgelassen. Genutzt im Logik-Test (alle Kombinationen) und in der Langzeit-Simulation (jede Woche). */
export function readWeekCount(t: string): { planned: number; done: number; open: number; skipped: number; extra: number } | null {
  const num = (re: RegExp) => { const m = re.exec(t); return m ? +m[1] : 0; };
  if (/^Keine Einheit geplant/.test(t)) return { planned: 0, done: 0, open: 0, skipped: 0, extra: num(/(\d+) extra/) };
  const all = /^Alle (\d+) geplanten Einheiten ausgelassen/.exec(t);
  if (all) return { planned: +all[1], done: 0, open: 0, skipped: +all[1], extra: num(/(\d+) extra/) };
  const m = /^(\d+) von (\d+) Einheiten (?:geschafft|erledigt)/.exec(t); if (!m) return null;
  const done = +m[1], n = +m[2], open = num(/(\d+) offen/), skipped = num(/(\d+) ausgelassen/);
  const planned = skipped ? num(/\((\d+) geplant\)/) : n;
  if (done + open !== n) return null;
  return { planned, done, open, skipped, extra: num(/(\d+) extra/) };
}
