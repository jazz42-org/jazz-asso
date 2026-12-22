-- Ogni chiave per le app vale solo per ciò per cui è stata creata (revisione di sicurezza del 2026-12-22).
-- Le chiavi già create restano sulla sola rubrica: per la posta o la memoria se ne crea una nuova.
ALTER TABLE chiavi_app ADD COLUMN ambiti TEXT NOT NULL DEFAULT '["rubrica"]';
