-- Connettori dell'associazione: AI, Telegram, WhatsApp, account Google. "dati" è cifrato (worker/segreti.js), "pubblico" si può mostrare.
CREATE TABLE connettori (org_id INTEGER NOT NULL REFERENCES organizzazioni(id) ON DELETE CASCADE, tipo TEXT NOT NULL,
  dati TEXT NOT NULL, pubblico TEXT NOT NULL DEFAULT '{}', creato TEXT NOT NULL DEFAULT (datetime('now')), PRIMARY KEY (org_id, tipo));

-- Collegamento a Google in corso: lo stato monouso torna con l'utente da Google.
CREATE TABLE stati_oauth (hash TEXT PRIMARY KEY, org_id INTEGER NOT NULL REFERENCES organizzazioni(id) ON DELETE CASCADE,
  utente_id INTEGER NOT NULL REFERENCES utenti(id) ON DELETE CASCADE, scade TEXT NOT NULL);

-- Inbox condivisa: ogni messaggio che entra o esce, da qualsiasi canale.
CREATE TABLE messaggi (id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL REFERENCES organizzazioni(id) ON DELETE CASCADE,
  canale TEXT NOT NULL CHECK (canale IN ('gmail', 'telegram', 'whatsapp', 'jazz', 'app')), conto TEXT NOT NULL DEFAULT '',
  filo TEXT NOT NULL, esterno_id TEXT, verso TEXT NOT NULL CHECK (verso IN ('entra', 'esce')),
  da TEXT, da_nome TEXT, a TEXT, oggetto TEXT, testo TEXT NOT NULL DEFAULT '', lingua TEXT, traduzione TEXT,
  data TEXT NOT NULL DEFAULT (datetime('now')), letto INTEGER NOT NULL DEFAULT 0,
  stato TEXT NOT NULL DEFAULT 'ricevuto' CHECK (stato IN ('ricevuto', 'bozza', 'inviato', 'errore', 'archiviato')),
  persona_id INTEGER REFERENCES persone(id) ON DELETE SET NULL, utente_id INTEGER REFERENCES utenti(id) ON DELETE SET NULL,
  allegati TEXT NOT NULL DEFAULT '[]', errore TEXT);
CREATE UNIQUE INDEX messaggi_esterni ON messaggi(org_id, canale, esterno_id) WHERE esterno_id IS NOT NULL;
CREATE INDEX messaggi_fili ON messaggi(org_id, filo, data);
CREATE INDEX messaggi_data ON messaggi(org_id, data);

-- Risposte già pronte, anche automatiche (una per canale al primo messaggio di un filo).
CREATE TABLE risposte_tipo (id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL REFERENCES organizzazioni(id) ON DELETE CASCADE,
  nome TEXT NOT NULL, testo TEXT NOT NULL, automatica INTEGER NOT NULL DEFAULT 0, canali TEXT NOT NULL DEFAULT '[]');

-- Altre app Jazz collegate (JazzDonor, JazzGrant...): indirizzo e chiave per leggere i loro dati, chiave cifrata.
CREATE TABLE collegamenti (id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL REFERENCES organizzazioni(id) ON DELETE CASCADE,
  nome TEXT NOT NULL, url TEXT NOT NULL, chiave TEXT NOT NULL, creato TEXT NOT NULL DEFAULT (datetime('now')));
