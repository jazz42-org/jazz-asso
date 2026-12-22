-- Outlook (Microsoft 365, Outlook.com) come canale dell'inbox: il vincolo sui canali si allarga, ricreando la tabella.
CREATE TABLE messaggi_nuova (id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL REFERENCES organizzazioni(id) ON DELETE CASCADE,
  canale TEXT NOT NULL CHECK (canale IN ('gmail', 'outlook', 'telegram', 'whatsapp', 'jazz', 'app')), conto TEXT NOT NULL DEFAULT '',
  filo TEXT NOT NULL, esterno_id TEXT, verso TEXT NOT NULL CHECK (verso IN ('entra', 'esce')),
  da TEXT, da_nome TEXT, a TEXT, oggetto TEXT, testo TEXT NOT NULL DEFAULT '', lingua TEXT, traduzione TEXT,
  data TEXT NOT NULL DEFAULT (datetime('now')), letto INTEGER NOT NULL DEFAULT 0,
  stato TEXT NOT NULL DEFAULT 'ricevuto' CHECK (stato IN ('ricevuto', 'bozza', 'inviato', 'errore', 'archiviato')),
  persona_id INTEGER REFERENCES persone(id) ON DELETE SET NULL, utente_id INTEGER REFERENCES utenti(id) ON DELETE SET NULL,
  allegati TEXT NOT NULL DEFAULT '[]', errore TEXT);
INSERT INTO messaggi_nuova SELECT * FROM messaggi;
DROP TABLE messaggi;
ALTER TABLE messaggi_nuova RENAME TO messaggi;
CREATE UNIQUE INDEX messaggi_esterni ON messaggi(org_id, canale, esterno_id) WHERE esterno_id IS NOT NULL;
CREATE INDEX messaggi_fili ON messaggi(org_id, filo, data);
CREATE INDEX messaggi_data ON messaggi(org_id, data);
