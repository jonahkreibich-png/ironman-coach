/* Auftrag 51, Fehlerart K1 (docs/fehlerarten.md): Code im Zeilenkommentar verschluckt. Gefunden in plangen.ts paceCtx: ein „// …“ mitten
   in der Zeile schaltete „...swimBase(p, today), indoor, bikeName,“ ab – die Typprüfung merkt das nicht, weil die Felder optional sind.
   Prüft den ganzen Code: hinter „//“ darf nichts stehen, das wie weiterer Code aussieht (Spread, Aufruf mit Komma am Zeilenende,
   Feld: Wert,). */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const STR = /'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|`(?:[^`\\]|\\.)*`/g;
const CODEISH = /\.\.\.[a-zA-Z_][\w.]*[(,]|,\s*[a-zA-Z_]\w*\s*:\s*[\w(]+,\s*$|[a-zA-Z_]\w*\(.*\)\s*[,;]\s*$/;
export function swallowed(line: string): string | null {
  const code = line.replace(STR, s => ' '.repeat(s.length));
  const k = code.search(/(^|[^:/])\/\/ /);
  if (k < 0) return null;
  const c = line.slice(k);
  return CODEISH.test(c) ? c : null;
}
function files(d: string, out: string[] = []): string[] {
  for (const f of fs.readdirSync(d)) {
    const p = path.join(d, f);
    if (fs.statSync(p).isDirectory()) { if (f !== 'node_modules') files(p, out); } else if (/\.(ts|mjs)$/.test(f)) out.push(p);
  }
  return out;
}

describe('Auftrag 51: kein Code im Zeilenkommentar', () => {
  it('erkennt den gefundenen Fall', () => {
    expect(swallowed("    bikeKmh: x, ftp: y ? 1 : null, // Auftrag 51: Watt-Zonen nur, wenn genau ...swimBase(p, today), indoor, bikeName,")).not.toBeNull();
    expect(swallowed("  a: 1, // normaler Kommentar (z. B. 3 × 10 min)")).toBeNull();
    expect(swallowed("  const u = 'https://x.de/a'; // Adresse")).toBeNull();
  });
  it('shared, web/src und server/src sind frei davon', () => {
    const bad = ['shared', 'web/src', 'server/src'].flatMap(d => files(path.resolve(d)))
      .flatMap(f => fs.readFileSync(f, 'utf8').split('\n').map((l, i) => swallowed(l) ? `${path.relative('.', f)}:${i + 1}` : null).filter(Boolean));
    expect(bad).toEqual([]);
  });
});
