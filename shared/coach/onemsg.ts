/* Auftrag 47: genau eine Coach-Nachricht pro Einheit – Bewertung plus wichtigste Neuigkeit in einem Satz, alles Weitere beim Antippen.
   Vorher kamen nach einer Einheit bis zu 4 Nachrichten (Bewertung, Tempo angepasst, Schwimm-Stufe, Bestwert), je nachdem, welcher Teil der App
   zuerst rechnete. Die Erzeuger bleiben, wie sie sind (ihre Kennung verhindert Wiederholungen); hier werden ihre Nachrichten an der Bewertung
   eingehängt (folded) und nicht mehr einzeln gezeigt. Eine Stelle für App (afterCompute) und Server (dedupeMsgChanges), ohne Nebenwirkung:
   ein zweiter Lauf ändert nichts. Vorschläge, Warnungen, Wichtiges zur Gesundheit und Texte aus Ring-Werten (aiExcluded) bleiben immer eigene Nachrichten. */
import { localDate } from '../tz';

export interface News { id: string; /** Zeile beim Antippen */ t: string; /** gehört in die Kernaussage (ein Satz) */ lead?: string }
const MIN = 60000, DAY = 86400000;
/** Texte, die zum Training gehören, aber keine eigene Nachricht sind */
const DUE = /^msg-testdue-/, RATE = /^msg-swimrate-/, STAGE = /^msg-swim-(?!legacy)/, TEST = /^msg-test-/, TREND = /^msg-trend-/, GOAL = /^msg-stage-/, ANA = /^msg-ana-(?!prop-|test-)/, BEST = /^msg-ana-(?:swim-crawl|swim-pull|best-)/;
const sentence = (t: string) => String(t || '').trim().replace(/[.\s]*$/, '.');
const isReview = (m: any) => !!m && !m.deleted && m.kind === 'session' && /^msg-review-/.test(m.id || '');
const candidate = (m: any) => !!m && !m.deleted && !m.folded && !m.aiExcluded && !m.pinned && m.from !== 'user' && !m.chat && !m.proposal && !(m.options || []).length && !(m.actions || []).length
  && (RATE.test(m.id) || STAGE.test(m.id) || TEST.test(m.id) || TREND.test(m.id) || GOAL.test(m.id) || DUE.test(m.id) || (ANA.test(m.id) && m.kind !== 'warning'));
function newsOf(m: any): News | null {
  if (BEST.test(m.id)) return null;   // steht schon in der Bewertung (sessionNews, immer mit den aktuellen Werten)
  const title = String(m.title || '').replace(/[.\s]*$/, ''), text = sentence(m.text);
  if (RATE.test(m.id)) return { id: m.id, t: `Plan: ${text}` };
  if (STAGE.test(m.id)) return { id: m.id, t: `${title}: ${text}` };
  if (TEST.test(m.id) || TREND.test(m.id)) return { id: m.id, t: text, lead: sentence(title) };
  if (GOAL.test(m.id) || DUE.test(m.id)) return { id: m.id, t: text, lead: sentence(title) };
  if (m.kind === 'adjust') return { id: m.id, t: `Plan: ${text}` };
  return { id: m.id, t: `${title}: ${text}` };
}
/** Text einer Bewertung aus dem reinen Ergebnis (resultText) und den Neuigkeiten: Kernaussage, Leerzeile, Details */
export function reviewText(result: string, news: News[] = []): string {
  if (!news.length) return result;
  const i = result.indexOf('\n'); let lead = i < 0 ? result : result.slice(0, i); const rest = i < 0 ? '' : result.slice(i).trim();
  // ein Satz Neuigkeit: Bestwert (steht schon in der Kernaussage) vor Test, Zonen, Etappenziel
  const top = /Neuer Bestwert/.test(lead) ? null : news.find(n => n.lead);
  if (top) lead = `${lead.trim()} ${top.lead}`;
  return [lead.trim(), [rest, ...news.map(n => '• ' + n.t)].filter(Boolean).join('\n')].join('\n\n');
}
const reviewDay = (m: any) => m.date || localDate(m.at);
const touched = (m: any) => Math.max(m.at || 0, m.updated || 0);
/** Nachrichten an die Bewertung derselben Einheit hängen. Liefert nur geänderte Nachrichten (neue Objekte). */
export function foldNews(msgs: Record<string, any>, now: number): any[] {
  const all = Object.values(msgs || {}).filter(Boolean) as any[];
  const out = new Map<string, any>(); const get = (m: any) => out.get(m.id) || m;
  const reviews = all.filter(m => isReview(m) && now - (m.at || 0) < 14 * DAY);
  const reviewFor = (m: any): any => {
    const day = m.date || localDate(m.at); const swim = RATE.test(m.id) || STAGE.test(m.id) || /^msg-ana-(swim|best-swim)/.test(m.id);
    const sid = TEST.test(m.id) ? m.id.replace(TEST, '') : null;
    return reviews.filter(r => {
      if (sid) return r.id === 'msg-review-' + sid;
      if (reviewDay(r) !== day && localDate(r.at) !== localDate(m.at)) return false;
      const sp = r.sport || (/Schwimm/i.test(r.title || '') ? 'swim' : ''); if (swim && sp && sp !== 'swim') return false; if (swim && !sp) return false;
      // kurz vor bis eine Stunde nach der Bewertung (der Server rechnet alle 30 min)
      return [r.at || 0, touched(r)].some(t => m.at >= t - 20 * MIN && m.at <= t + 60 * MIN);
    }).sort((a, b) => Math.abs(a.at - m.at) - Math.abs(b.at - m.at))[0];
  };
  for (const m of all) {
    if (!candidate(m) || now - (m.at || 0) > 14 * DAY) continue;
    const day = m.date || localDate(m.at);
    const sid = TEST.test(m.id) ? m.id.replace(TEST, '') : null;
    const r = reviewFor(m);
    // Tempo-Anpassung ohne Bewertung daneben: leise (steht im Plan), keine eigene Nachricht
    if (!r && RATE.test(m.id)) { if (now - m.at > 60 * MIN) out.set(m.id, { ...m, folded: 'plan', unread: false }); continue; }
    // Auftrag 49: unabhängige Hinweise ohne Einheit daneben (Etappenziel, Zonen-Trend, Analyse) höchstens einmal am Tag – die erste Nachricht
    // des Tages nimmt die weiteren auf (Details beim Antippen). Erst nach einer Stunde, damit eine spätere Bewertung sie noch aufnehmen kann.
    if (!r) {
      if (now - (m.at || 0) <= 60 * MIN || sid) continue;
      const host = all.filter(h => h !== m && candidate(get(h)) && now - (h.at || 0) <= 14 * DAY && !reviewFor(h) && !RATE.test(h.id) && !/^msg-test-/.test(h.id) && !reviews.some(rv => rv.id === h.id) && (h.date || localDate(h.at)) === day && ((h.at || 0) < (m.at || 0) || ((h.at || 0) === (m.at || 0) && h.id < m.id)) && !out.get(h.id)?.folded)
        .sort((a, b) => (a.at || 0) - (b.at || 0) || (a.id < b.id ? -1 : 1))[0];
      if (!host) continue;
      const cur = get(host); const n0 = newsOf(m); out.set(m.id, { ...m, folded: host.id, unread: false });
      if (!n0 || (cur.news || []).some((x: News) => x.id === n0.id)) continue;
      const news = [...(cur.news || []), { id: n0.id, t: n0.lead ? `${n0.lead.replace(/[.\s]*$/, '')}: ${n0.t}` : n0.t }];
      const result = cur.resultText ?? cur.text;
      out.set(host.id, { ...cur, resultText: result, news, text: reviewText(result, news) });
      continue;
    }
    const cur = get(r); const n = newsOf(m);
    out.set(m.id, { ...m, folded: r.id, unread: false });
    if (!n || (cur.news || []).some((x: News) => x.id === n.id)) continue;
    // dieselbe Art nur einmal (neuere Fassung ersetzt die ältere)
    const kindOf = (id: string) => id.replace(/-[^-]*$/, ''); const same = STAGE.test(m.id) || RATE.test(m.id);
    const news = [...(cur.news || []).filter((x: News) => !(same && kindOf(x.id) === kindOf(n.id))), n];
    const result = cur.resultText ?? cur.text;
    out.set(r.id, { ...cur, resultText: result, news, text: reviewText(result, news), ...(n.lead && !cur.unread ? { unread: true } : {}) });
  }
  return [...out.values()];
}
/** Neue Fassung einer Bewertung: gleiche Nachricht, kleines „aktualisiert“; überholte Schwimm-Zeilen fallen weg */
export function updateReview(old: any, next: any, result: string, how: 'quiet' | 'corrected', now: number): any {
  const news = ((old && old.news) || []).filter((n: News) => how === 'quiet' || !(RATE.test(n.id) || STAGE.test(n.id) || ANA.test(n.id)));
  const { news: _n, ...rest } = old || {};
  return { ...rest, ...next, at: (old && old.at) || next.at, resultText: result, text: reviewText(result, news), ...(news.length ? { news } : {}), ...(how === 'corrected' ? { updated: now } : {}), unread: !!(old && old.unread) };
}
