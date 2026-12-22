-- Inbox unica: le app Jazz collegate (JazzGrant, JazzDonor) passano i loro messaggi. Fin dove si è letto e l'ultimo errore.
ALTER TABLE collegamenti ADD COLUMN posta_dal TEXT;
ALTER TABLE collegamenti ADD COLUMN posta_stato TEXT;
