-- Auftrag 49: Protokoll der Mitteilungen mit Titel, Text und Auslöser (Admin-Bereich). Der Text ist immer die Fassung ohne
-- Gesundheitswerte (wie „Inhalte auf dem Sperrbildschirm ausblenden“), Einträge werden nach 14 Tagen gelöscht.
ALTER TABLE push_log ADD COLUMN title TEXT;
ALTER TABLE push_log ADD COLUMN body TEXT;
ALTER TABLE push_log ADD COLUMN reason TEXT;
