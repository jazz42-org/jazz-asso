-- Blocco 1 e 3: logo dell'ente, preferenze degli utenti, documenti (i file stanno in R2, qui i dati e il testo letto).
ALTER TABLE organizzazioni ADD COLUMN logo TEXT;          -- chiave R2 del logo in uso
ALTER TABLE organizzazioni ADD COLUMN logo_fondo TEXT;    -- chiaro | scuro
ALTER TABLE organizzazioni ADD COLUMN opzioni TEXT NOT NULL DEFAULT '{}'; -- moduli facoltativi (pif) e altre scelte dell'ente
CREATE TABLE preferenze (utente_id INTEGER PRIMARY KEY REFERENCES utenti(id) ON DELETE CASCADE, dati TEXT NOT NULL DEFAULT '{}');
-- ambito: ente | statuto | persona | pagamento | quote | verbale | carica | sport | polizza | posta. rif_id: l'oggetto a cui è allegato.
CREATE TABLE documenti (id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL REFERENCES organizzazioni(id) ON DELETE CASCADE, ambito TEXT NOT NULL, rif_id INTEGER,
  nome TEXT NOT NULL, mime TEXT NOT NULL, byte INTEGER NOT NULL, chiave TEXT NOT NULL UNIQUE, testo TEXT, fonte TEXT NOT NULL DEFAULT 'caricato',
  creato TEXT NOT NULL DEFAULT (datetime('now')), utente_id INTEGER REFERENCES utenti(id) ON DELETE SET NULL);
CREATE INDEX documenti_dove ON documenti (org_id, ambito, rif_id);
