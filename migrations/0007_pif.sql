-- PIF dell'ente (modulo facoltativo, si accende da opzioni.pif.attivo): una riga per sezione e lingua.
CREATE TABLE pif_sezioni (org_id INTEGER NOT NULL REFERENCES organizzazioni(id) ON DELETE CASCADE, lingua TEXT NOT NULL CHECK (lingua IN ('it', 'en')),
  chiave TEXT NOT NULL, testo TEXT NOT NULL DEFAULT '', stato TEXT NOT NULL DEFAULT 'bozza' CHECK (stato IN ('bozza', 'rivista')),
  modificato TEXT NOT NULL DEFAULT (datetime('now')), PRIMARY KEY (org_id, lingua, chiave));
