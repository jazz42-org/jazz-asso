-- JazzAsso, schema iniziale (D1, cioè SQLite). Importi in centesimi, date YYYY-MM-DD.

-- Accesso: utenti, sessioni, inviti. Il primo utente diventa amministratore.
CREATE TABLE utenti (id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL, nome TEXT NOT NULL, ruolo TEXT NOT NULL DEFAULT 'membro' CHECK (ruolo IN ('admin', 'membro', 'lettore')),
  hash TEXT NOT NULL, attivo INTEGER NOT NULL DEFAULT 1, creato TEXT NOT NULL DEFAULT (datetime('now')), ultimo_accesso TEXT);
CREATE TABLE sessioni (hash TEXT PRIMARY KEY, utente_id INTEGER NOT NULL REFERENCES utenti(id) ON DELETE CASCADE, scade INTEGER NOT NULL);
CREATE TABLE inviti (id INTEGER PRIMARY KEY, hash TEXT UNIQUE NOT NULL, email TEXT NOT NULL, ruolo TEXT NOT NULL, org TEXT NOT NULL DEFAULT '[]',
  creato TEXT NOT NULL DEFAULT (datetime('now')), scade INTEGER NOT NULL, usato TEXT);
CREATE TABLE tentativi (chiave TEXT NOT NULL, quando INTEGER NOT NULL);
CREATE INDEX tentativi_chiave ON tentativi (chiave);

-- L'ente. tipo: informale | ets | asd | ets_asd. chiusura dell'esercizio: MM-DD.
CREATE TABLE organizzazioni (id INTEGER PRIMARY KEY, slug TEXT UNIQUE NOT NULL, nome TEXT NOT NULL, tipo TEXT NOT NULL DEFAULT 'informale',
  citta TEXT, chiusura TEXT NOT NULL DEFAULT '12-31', runts INTEGER NOT NULL DEFAULT 0, rasd INTEGER NOT NULL DEFAULT 0,
  cinque_mille TEXT NOT NULL DEFAULT 'no', creata TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE utenti_org (utente_id INTEGER NOT NULL REFERENCES utenti(id) ON DELETE CASCADE, org_id INTEGER NOT NULL REFERENCES organizzazioni(id) ON DELETE CASCADE, PRIMARY KEY (utente_id, org_id));

-- Rubrica comune: la scrive JazzAsso, le altre app Jazz la leggono (API /api/v1/rubrica).
CREATE TABLE persone (id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL REFERENCES organizzazioni(id) ON DELETE CASCADE,
  nome TEXT NOT NULL DEFAULT '', cognome TEXT NOT NULL DEFAULT '', email TEXT, telefono TEXT, data_nascita TEXT, codice_fiscale TEXT, indirizzo TEXT, note TEXT,
  creata TEXT NOT NULL DEFAULT (datetime('now')), aggiornata TEXT NOT NULL DEFAULT (datetime('now')));
CREATE INDEX persone_org ON persone (org_id, cognome, nome);
-- ruolo: volontario | tesserato | contatto (socio viene dal libro soci). non_occasionale: per il registro dei volontari.
CREATE TABLE ruoli (persona_id INTEGER NOT NULL REFERENCES persone(id) ON DELETE CASCADE, ruolo TEXT NOT NULL CHECK (ruolo IN ('volontario', 'tesserato', 'contatto')),
  dal TEXT, al TEXT, non_occasionale INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (persona_id, ruolo));
-- tipo: comunicazioni | newsletter | foto
CREATE TABLE consensi (persona_id INTEGER NOT NULL REFERENCES persone(id) ON DELETE CASCADE, tipo TEXT NOT NULL CHECK (tipo IN ('comunicazioni', 'newsletter', 'foto')),
  dato INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY (persona_id, tipo));

-- Libro soci: niente DELETE dall'app, il recesso chiude la voce.
CREATE TABLE libro_soci (id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL REFERENCES organizzazioni(id) ON DELETE CASCADE,
  persona_id INTEGER NOT NULL REFERENCES persone(id), numero INTEGER NOT NULL, ammissione TEXT NOT NULL, recesso TEXT, motivo TEXT, UNIQUE (org_id, numero));
CREATE UNIQUE INDEX libro_una_aperta ON libro_soci (org_id, persona_id) WHERE recesso IS NULL;

-- Quote: importo e termine per anno, pagamenti con ricevuta numerata per anno.
CREATE TABLE quote_anno (org_id INTEGER NOT NULL REFERENCES organizzazioni(id) ON DELETE CASCADE, anno INTEGER NOT NULL, importo_cent INTEGER, scadenza TEXT, PRIMARY KEY (org_id, anno));
CREATE TABLE pagamenti (id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL REFERENCES organizzazioni(id) ON DELETE CASCADE, persona_id INTEGER NOT NULL REFERENCES persone(id),
  anno INTEGER NOT NULL, ricevuta INTEGER NOT NULL, importo_cent INTEGER NOT NULL, data TEXT NOT NULL, metodo TEXT NOT NULL, annullata INTEGER NOT NULL DEFAULT 0,
  UNIQUE (org_id, anno, ricevuta));

-- Organi e cariche; verbali bloccati dopo l'approvazione. organo: assemblea | consiglio | controllo | altro
CREATE TABLE cariche (id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL REFERENCES organizzazioni(id) ON DELETE CASCADE, persona_id INTEGER NOT NULL REFERENCES persone(id),
  organo TEXT NOT NULL, carica TEXT NOT NULL, dal TEXT NOT NULL, al TEXT);
CREATE TABLE verbali (id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL REFERENCES organizzazioni(id) ON DELETE CASCADE, organo TEXT NOT NULL, numero INTEGER NOT NULL,
  data TEXT NOT NULL, titolo TEXT NOT NULL, testo TEXT NOT NULL DEFAULT '', modifica_statuto INTEGER NOT NULL DEFAULT 0,
  stato TEXT NOT NULL DEFAULT 'bozza' CHECK (stato IN ('bozza', 'approvato')), approvato TEXT, UNIQUE (org_id, organo, numero));
CREATE TRIGGER verbale_bloccato BEFORE UPDATE ON verbali WHEN OLD.stato = 'approvato'
  BEGIN SELECT RAISE(ABORT, 'Il verbale approvato non si può modificare.'); END;
CREATE TRIGGER verbale_non_si_cancella BEFORE DELETE ON verbali WHEN OLD.stato = 'approvato'
  BEGIN SELECT RAISE(ABORT, 'Il verbale approvato non si può cancellare.'); END;

-- Volontari: polizze. Sport: tessere e certificati medici.
CREATE TABLE polizze (id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL REFERENCES organizzazioni(id) ON DELETE CASCADE, compagnia TEXT NOT NULL, scadenza TEXT, note TEXT);
CREATE TABLE sport (id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL REFERENCES organizzazioni(id) ON DELETE CASCADE, persona_id INTEGER NOT NULL REFERENCES persone(id) ON DELETE CASCADE,
  tipo TEXT NOT NULL CHECK (tipo IN ('tessera', 'certificato')), ente TEXT, numero TEXT, agonistico INTEGER NOT NULL DEFAULT 0, scadenza TEXT);

-- Scadenze: quelle a mano e le chiavi di quelle già fatte.
CREATE TABLE scadenze_altre (id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL REFERENCES organizzazioni(id) ON DELETE CASCADE, data TEXT NOT NULL, cosa TEXT NOT NULL);
CREATE TABLE scadenze_fatte (org_id INTEGER NOT NULL REFERENCES organizzazioni(id) ON DELETE CASCADE, chiave TEXT NOT NULL, quando TEXT NOT NULL DEFAULT (datetime('now')), PRIMARY KEY (org_id, chiave));

-- Chiavi delle altre app Jazz per leggere la rubrica: si salva solo l'impronta.
CREATE TABLE chiavi_app (id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL REFERENCES organizzazioni(id) ON DELETE CASCADE, nome TEXT NOT NULL, hash TEXT UNIQUE NOT NULL,
  creata TEXT NOT NULL DEFAULT (datetime('now')), ultimo_uso TEXT);
