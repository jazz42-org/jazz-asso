# Sicurezza

Se trovi un problema di sicurezza non aprire una issue pubblica: usa la segnalazione privata di GitHub (scheda Security) o scrivi a info@jazz42.org con i passi per riprodurlo. Rispondiamo entro una settimana.

Ogni installazione è responsabile dei propri dati:

- aggiorna spesso (`git pull`, poi migrazioni e `wrangler deploy`, vedi README);
- `SEGRETO` deve avere almeno 32 caratteri a caso: più corto non viene accettato;
- tieni `SEGRETO`, `GOOGLE_SEGRETO` e `MS_SEGRETO` solo nei segreti del Worker (`wrangler secret put`) o in `.dev.vars` in locale, mai nel repo;
- le chiavi AI e i token di WhatsApp e Telegram si mettono in Impostazioni: sono cifrati nel database con `SEGRETO`.
