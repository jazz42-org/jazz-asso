-- Inbox come JazzGrant: cartelle per conversazione, bozza salvata, mittenti esclusi.
-- cartella NULL = si calcola: "Risposte" se l'ultimo messaggio è nostro, altrimenti "Da rispondere".
CREATE TABLE fili (org_id INTEGER NOT NULL REFERENCES organizzazioni(id) ON DELETE CASCADE, filo TEXT NOT NULL,
  cartella TEXT CHECK (cartella IN ('altra', 'risposte', 'scartate', 'archiviate')), motivo TEXT, controllata INTEGER NOT NULL DEFAULT 0,
  bozza TEXT, bozza_it TEXT, bozza_lingua TEXT, bozza_allegati TEXT NOT NULL DEFAULT '[]', modificato TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (org_id, filo));
INSERT INTO fili (org_id, filo, cartella) SELECT DISTINCT org_id, filo, 'archiviate' FROM messaggi WHERE stato = 'archiviato';
UPDATE messaggi SET stato = CASE verso WHEN 'entra' THEN 'ricevuto' ELSE 'inviato' END WHERE stato = 'archiviato';
CREATE TABLE esclusi (org_id INTEGER NOT NULL REFERENCES organizzazioni(id) ON DELETE CASCADE, tipo TEXT NOT NULL CHECK (tipo IN ('blocca', 'ammetti')),
  valore TEXT NOT NULL, PRIMARY KEY (org_id, tipo, valore));
ALTER TABLE messaggi ADD COLUMN automatico INTEGER NOT NULL DEFAULT 0;
