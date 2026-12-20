/* Auftrag 56 (4): Prognose je Zieltyp gegen unabhängige Referenzen (tests/helpers/prog-ref.ts) als Tabelle.
   Aufruf: npx tsx scripts/prognose-abgleich.ts [--json datei]  – Abweichung = App / Mitte der Referenz − 1 */
import fs from 'node:fs';
import { allRefRows, fmtT } from '../tests/helpers/prog-ref';

const rows = allRefRows();
const pct = (x: number) => `${x >= 0 ? '+' : '−'}${Math.abs(x * 100).toFixed(1).replace('.', ',')} %`;
console.log('| Fall | Teil | App | Referenz (Bereich) | Abweichung |');
console.log('|---|---|---|---|---|');
for (const r of rows) console.log(`| ${r.id} | ${r.leg} | ${fmtT(r.app)} | ${fmtT(r.ref)} (${fmtT(r.lo)}–${fmtT(r.hi)}) | ${pct(r.dev)}${r.inRange ? '' : ' ⚠'} |`);
const tot = rows.filter(r => r.leg === 'Gesamt');
console.log(`\nGesamt: ${tot.length} Fälle, ${tot.filter(r => r.inRange).length} im Referenzbereich, größte Abweichung ${pct(tot.reduce((m, r) => Math.abs(r.dev) > Math.abs(m) ? r.dev : m, 0))}`);
const i = process.argv.indexOf('--json'); if (i > 0) fs.writeFileSync(process.argv[i + 1], JSON.stringify(rows, null, 1));
