#!/usr/bin/env node
/* Auftrag 56 (Fehlerart R1, Regel „Ehrliche Berichte“): ERGEBNIS.md und FUER-JONAH.md dürfen nur Dateien nennen, die es gibt, und jedes
   „ja“ in einer Tabelle des aktuellen Auftrags braucht einen Beleg (Bild oder Test, der wirklich existiert).
   Auftrag 55 nannte docs/design/a55/*.png, die im Hauptordner fehlten, und meldete überall „ja“, obwohl es sichtbar kaputt war.
   Aufruf: node scripts/bericht-pruefen.mjs [Datei …]   Exit 1 bei Befund. Läuft im Pflichtlauf mit. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const files = process.argv.slice(2).length ? process.argv.slice(2) : ['ERGEBNIS.md', 'FUER-JONAH.md'];
const EXT = 'png|jpe?g|md|ts|mjs|js|json|html|css|sql|txt|pdf|csv|sqlite';
const PATH_RE = new RegExp(`(?<![\\w/.:-])((?:[\\w.-]+/)+[\\w.-]+\\.(?:${EXT}))(?![\\w/])`, 'g');

/** Dateipfade in einem Text (Markdown-Links, `Code`, freie Pfade); Adressen (https://…) zählen nicht */
export function pathsIn(text) {
  const out = new Set();
  const noUrls = String(text).replace(/https?:\/\/\S+/g, ' ');
  for (const m of noUrls.matchAll(/\]\(([^)\s#]+)(?:#[^)]*)?\)/g)) if (!/^[a-z]+:/i.test(m[1])) out.add(m[1].replace(/^\.\//, ''));
  for (const m of noUrls.matchAll(PATH_RE)) out.add(m[1].replace(/^\.\//, ''));
  return [...out].filter(p => !p.includes('*') && !p.includes('<') && !/^\.\.\//.test(p));
}
/** Abschnitt des aktuellen Auftrags: vom Anfang bis zur zweiten Überschrift erster Ebene („# Auftrag …“) */
export function currentSection(text) {
  const lines = String(text).split(/\r?\n/); const out = [];
  let h1 = 0;
  for (const l of lines) { if (/^# /.test(l)) { h1++; if (h1 > 1) break; } out.push(l); }
  return out.join('\n');
}
/** Tabellenzeilen mit „ja“ ohne Beleg: in der Zeile oder in den Zeilen über der Tabelle (Kopf) muss ein Bild oder Test stehen */
export function unprovedYes(section, exists) {
  const bad = []; const lines = section.split(/\r?\n/);
  let tableStart = -1;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (!/^\s*\|/.test(l)) { tableStart = -1; continue; }
    if (tableStart < 0) tableStart = i;
    const cells = l.split('|').slice(1, -1).map(c => c.trim());
    if (!cells.some(c => /^ja\b/i.test(c))) continue;
    // Beleg: Pfad in der Zeile selbst oder im Absatz direkt über der Tabelle (bis 6 Zeilen)
    const ctx = [l, ...lines.slice(Math.max(0, tableStart - 6), tableStart)].join('\n');
    const proof = pathsIn(ctx).filter(p => /\.(png|jpe?g)$|\.(spec|test)\.ts$|tests\/|scripts\//.test(p) && exists(p));
    if (!proof.length) bad.push(`„ja“ ohne Beleg (Bild oder Test): ${l.trim().slice(0, 120)}`);
  }
  return bad;
}
export function checkReport(file, read = f => fs.readFileSync(path.join(ROOT, f), 'utf8'), exists = p => fs.existsSync(path.join(ROOT, p))) {
  if (!exists(file)) return [];
  const text = read(file); const sec = file === 'ERGEBNIS.md' ? currentSection(text) : text;
  const bad = [];
  for (const p of pathsIn(sec)) if (!exists(p)) bad.push(`${file}: Datei fehlt: ${p}`);
  for (const b of unprovedYes(sec, exists)) bad.push(`${file}: ${b}`);
  return bad;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const bad = files.flatMap(f => checkReport(f));
  if (bad.length) { console.error('Bericht-Prüfung ROT (Regel „Ehrliche Berichte“):\n  ' + bad.join('\n  ')); process.exit(1); }
  console.log(`Bericht-Prüfung grün: ${files.join(', ')} – alle genannten Dateien vorhanden, jedes „ja“ mit Beleg.`);
}
