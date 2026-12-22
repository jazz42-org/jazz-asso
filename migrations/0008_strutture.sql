-- Sport, strutture e locazioni: affitti di campi e palestre, concessioni comunali, convenzioni, comodati, licenze d'uso.
CREATE TABLE strutture (id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL REFERENCES organizzazioni(id) ON DELETE CASCADE,
  nome TEXT NOT NULL, tipo TEXT NOT NULL CHECK (tipo IN ('affitto', 'concessione', 'convenzione', 'comodato', 'licenza', 'altro')),
  controparte TEXT, indirizzo TEXT, inizio TEXT, scadenza TEXT, preavviso_giorni INTEGER CHECK (preavviso_giorni BETWEEN 0 AND 730),
  importo_cent INTEGER CHECK (importo_cent >= 0), periodo TEXT CHECK (periodo IN ('ora', 'mese', 'anno', 'stagione', 'una_tantum')),
  note TEXT, creato TEXT NOT NULL DEFAULT (datetime('now')));
