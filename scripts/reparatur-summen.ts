/* Auftrag 54 (1a, Fehlerart W6 „zwei Quellen für dieselbe Zahl“): Einheiten finden, deren gespeicherte Dauer bzw. Strecke nicht zur Summe des
   von Hand eingetragenen Ablaufs passt, und die Reparatur als Vorschau ausgeben. Gerechnet wird mit derselben Funktion wie beim Speichern
   (shared/ablauf sumConflicts → applyTotals). Gemessene Gesamtwerte der Uhr bleiben (measuredTotal).
   Aufruf: npx vite-node scripts/reparatur-summen.ts <sicherung.sql|kopie.sqlite> [ausgabe-ordner]  (Datei muss auf .sql bzw. .sqlite enden)
   Ergebnis: <ordner>/vorschau.txt und je Nutzer <ordner>/nutzer-<nr>.json für `node scripts/korrektur.mjs <ziel> <nr> <datei> "<Grund>"`
   (mit „base“, damit gleichzeitige Änderungen eines Geräts feldweise zusammengeführt werden). Ändert selbst nichts. */
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
// @ts-ignore reines JS
import { D1Shim } from '../server/test/d1-shim.mjs';
import { loadState } from '../server/src/coach';
import * as C from '../shared/core';
import { sumConflicts } from '../shared/ablauf';
import { ivThresholds } from '../shared/intervals';
import { duration } from '../shared/i18n';

export interface SumRepair { uid: number; kind: 'session' | 'custom'; key: string; date: string; title: string; diffs: { key: string; stored: string | null; sum: string | null }[]; data: any; base: any }

export async function findSumRepairs(file: string): Promise<SumRepair[]> {
  const shim = new D1Shim(file); const env: any = { DB: shim };
  const ids = (shim.db.prepare('SELECT DISTINCT user_id AS id FROM records WHERE deleted = 0 ORDER BY user_id').all() as any[]).map(r => r.id);
  const out: SumRepair[] = [];
  for (const uid of ids) {
    const L: any = await loadState(env, uid); const st = L.state; const thr = ivThresholds(L.profile);
    for (const d of C.planDays(C.applyAdjustments(L.baseWeeks, st.adjustments || {}))) for (const s of d.sessions) {
      const x = (st.sessions || {})[s.id]; if (!x) continue;
      const r = sumConflicts(s, x, s.sport, thr);
      if (r.diffs.length) out.push({ uid, kind: 'session', key: s.id, date: d.date, title: s.title, diffs: r.diffs, data: r.fixed, base: x });
    }
    const raw = shim.db.prepare("SELECT key, data FROM records WHERE deleted = 0 AND kind = 'custom' AND user_id = ?").all(uid) as any[];
    for (const row of raw) {
      const w = JSON.parse(row.data); if (!w || !w.sport) continue;
      const r = sumConflicts(w.spec ? w : null, w, w.sport, thr); if (!r.diffs.length) continue;
      // wie put() in der App: bei einer erledigten Extra-Einheit ist die Dauer der Liste dieselbe Zahl
      const fixed = { ...r.fixed }; const n = (v: any) => (v == null || v === '' ? null : Number(String(v).replace(',', '.')));
      if (fixed.completed !== false && (fixed.source === 'manual' || fixed.plannedMinutes == null) && !fixed.trainingBlocks && !fixed.strengthTemplateId) { fixed.plannedMinutes = n(fixed.metrics.min); if (w.sport === 'run' || w.sport === 'bike') fixed.plannedKm = n(fixed.metrics.km); }
      out.push({ uid, kind: 'custom', key: row.key, date: w.date, title: w.title || w.sport, diffs: r.diffs, data: fixed, base: w });
    }
  }
  return out;
}

const word: Record<string, string> = { min: 'Dauer', km: 'Strecke', meters: 'Strecke' };
const show = (k: string, v: string | null) => v == null ? 'leer' : k === 'min' ? duration(Number(v)) : k === 'km' ? `${v} km` : `${v} m`;
export function previewText(list: SumRepair[]): string {
  if (!list.length) return 'Keine Einheit mit Widerspruch zwischen Gesamtwert und Ablauf.';
  return list.map(r => `Nutzer ${r.uid}, ${r.date}, ${r.title}: ${r.diffs.map(d => `${word[d.key]} ${show(d.key, d.stored)} → ${show(d.key, d.sum)}`).join(', ')}`).join('\n');
}

if (/vite-node/.test(process.argv[1] || '') && /\.(sql|sqlite)$/.test(process.argv[2] || '') && !process.env.VITEST) {
  const src = process.argv[2]; const dir = process.argv[3] || path.join('scratch', 'reparatur-summen');
  if (!src) { console.error('Aufruf: npx vite-node scripts/reparatur-summen.ts <sicherung.sql|kopie.sqlite> [ordner]'); process.exit(2); }
  let file = src;
  if (!src.endsWith('.sqlite')) { file = path.join(dir, 'kopie.sqlite'); fs.mkdirSync(dir, { recursive: true }); if (fs.existsSync(file)) fs.unlinkSync(file); const db = new DatabaseSync(file); db.exec(fs.readFileSync(src, 'utf8')); db.close(); }
  const list = await findSumRepairs(file);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'vorschau.txt'), previewText(list) + '\n');
  const byUser = new Map<number, any[]>();
  for (const r of list) { const l = byUser.get(r.uid) || []; l.push({ kind: r.kind, key: r.key, data: r.data, base: r.base }); byUser.set(r.uid, l); }
  for (const [uid, l] of byUser) fs.writeFileSync(path.join(dir, `nutzer-${uid}.json`), JSON.stringify(l, null, 1));
  console.log(previewText(list));
  console.log(`\n${list.length} Einheit(en). Dateien in ${dir}`);
}
