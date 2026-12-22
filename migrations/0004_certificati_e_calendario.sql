-- Tipo di certificato medico (vedi logica/certificati.js) e calendario .ics dell'ente (impronta del link segreto).
ALTER TABLE sport ADD COLUMN categoria TEXT;
UPDATE sport SET categoria = CASE WHEN agonistico = 1 THEN 'agonistico' ELSE 'non_agonistico' END WHERE tipo = 'certificato';
ALTER TABLE organizzazioni ADD COLUMN ics TEXT;
CREATE UNIQUE INDEX organizzazioni_ics ON organizzazioni(ics) WHERE ics IS NOT NULL;
