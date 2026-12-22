-- Blocco 2: proprietà a scelta (come Notion) per rubrica e libro soci, ruoli personalizzati, documento e tessera della persona.
ALTER TABLE persone ADD COLUMN extra TEXT NOT NULL DEFAULT '{}';   -- valori delle proprietà a scelta: { "<id proprietà>": valore }
ALTER TABLE persone ADD COLUMN doc_tipo TEXT;                      -- carta d'identità | passaporto | patente | permesso di soggiorno | altro
ALTER TABLE persone ADD COLUMN doc_numero TEXT;
ALTER TABLE persone ADD COLUMN doc_scadenza TEXT;
ALTER TABLE persone ADD COLUMN tessera_numero TEXT;
ALTER TABLE persone ADD COLUMN tessera_emessa TEXT;
ALTER TABLE persone ADD COLUMN tessera_scadenza TEXT;
ALTER TABLE libro_soci ADD COLUMN extra TEXT NOT NULL DEFAULT '{}';

-- tipo: testo | numero | data | scelta | scelte | spunta | email | telefono | link. opzioni: [{ "valore": "Giovani", "colore": "blu" }]
CREATE TABLE proprieta (id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL REFERENCES organizzazioni(id) ON DELETE CASCADE,
  tabella TEXT NOT NULL CHECK (tabella IN ('persone', 'libro')), nome TEXT NOT NULL, tipo TEXT NOT NULL, opzioni TEXT NOT NULL DEFAULT '[]', ordine INTEGER NOT NULL DEFAULT 0);

-- Ruoli personalizzati dell'ente, accanto a volontario, tesserato e contatto.
CREATE TABLE ruoli_ente (org_id INTEGER NOT NULL REFERENCES organizzazioni(id) ON DELETE CASCADE, chiave TEXT NOT NULL, nome TEXT NOT NULL, colore TEXT NOT NULL DEFAULT 'grigio',
  PRIMARY KEY (org_id, chiave));
-- La tabella ruoli perde il vincolo sui tre ruoli fissi: ora vale anche un ruolo dell'ente.
CREATE TABLE ruoli_nuova (persona_id INTEGER NOT NULL REFERENCES persone(id) ON DELETE CASCADE, ruolo TEXT NOT NULL, dal TEXT, al TEXT, non_occasionale INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (persona_id, ruolo));
INSERT INTO ruoli_nuova SELECT persona_id, ruolo, dal, al, non_occasionale FROM ruoli;
DROP TABLE ruoli;
ALTER TABLE ruoli_nuova RENAME TO ruoli;
