# JazzAsso

Gestionale open source per associazioni: rubrica, libro soci, quote con ricevute, organi e verbali, volontari, sport (tessere, certificati medici, strutture e locazioni), scadenze di legge (RUNTS, Registro attività sportive, 5 per mille), Inbox condivisa e Memoria dei documenti. Fa parte di [Jazz42](https://jazz42.org). Licenza MIT; i font inclusi (Instrument Sans, IBM Plex Mono) hanno la loro licenza OFL, in `app/public/fonts/`.

## Cosa fa

| Sezione | In breve |
|---|---|
| Scadenze | calcolate da regole scritte in `logica/scadenze.js`, ognuna con il link alla norma |
| Rubrica, Libro soci, Quote | persone con ruoli e consensi, importazione CSV, libro soci che non si cancella, ricevute PDF numerate |
| Organi e verbali, Volontari | cariche con date, verbali bloccati dopo l'approvazione, registro dei volontari e polizze |
| Sport | tessere e certificati medici; strutture e locazioni con fine dell'accordo e disdetta |
| Inbox | Gmail, Outlook, WhatsApp, Telegram e le altre app Jazz in un posto solo: cartelle, sintesi e bozza dell'AI, traduzione accanto, editor con formattazione, firma, risposta automatica, mittenti esclusi. Niente parte senza "Approva e invia" |
| Memoria | domande ai documenti dell'ente, con le fonti |
| Ente | anagrafica, documenti, app collegate, PIF |

L'AI è facoltativa: ogni associazione mette la sua chiave (Claude, OpenAI, Gemini, OpenRouter o un servizio compatibile) in Impostazioni, cifrata nel database.

Serve a gruppi informali, APS, ODV e altri ETS, ASD e SSD: il tipo di ente decide quali moduli e scadenze compaiono.

## Avvio in locale

Serve Node 22 o più recente. Nessun account Cloudflare.

```
npm install
npm run dev
```

Poi apri http://localhost:8787: il primo account che crei diventa amministratore.

`npm test` prova la logica (libro soci, quote, scadenze, importazione CSV). Con il server acceso, `node prove/api.mjs http://localhost:8787` prova le API da capo a fondo su un database vuoto.

## Com'è fatto

| Cartella | Cosa c'è |
|---|---|
| `logica/` | le regole, senza database: libro soci, quote, scadenze con le loro fonti, CSV |
| `worker/` | il Worker Cloudflare: API sotto `/api`, accesso con cookie |
| `migrations/` | lo schema del database D1 (SQLite) |
| `app/` | l'interfaccia React, costruita con Vite in `app/dist` |

Le regole delle scadenze stanno tutte in `logica/scadenze.js`, ognuna con il link alla norma. Se una legge cambia, si cambia lì e nel suo test.

## La rubrica per le altre app Jazz

JazzAsso scrive la rubrica dell'ente; le altre app (per esempio JazzSocial) la leggono e basta.

```
GET /api/v1/rubrica?ruolo=socio&consenso=newsletter
Authorization: Bearer <chiave creata in Impostazioni>
```

Ogni chiave vale solo per gli usi scelti quando la si crea: rubrica, memoria (`GET /api/v1/brain/cerca`) o posta ([PROTOCOLLO-POSTA.md](PROTOCOLLO-POSTA.md)). Con un altro uso la risposta è `403`.

Risponde con `versione`, `ente` e `persone` (id, nome, cognome, email, telefono, ruoli, consensi, aggiornata). Codice fiscale, data di nascita e indirizzo non escono mai.

## Pubblicare su Cloudflare (fai da te)

Workers e D1 rientrano nel piano gratuito. R2, dove vanno i file, ha una quota gratuita ma Cloudflare chiede di attivarlo dal pannello (con un metodo di pagamento) prima di creare il primo bucket.

1. `npx wrangler login`
2. `npx wrangler d1 create jazzasso` e copia il `database_id` in `wrangler.jsonc`.
3. `npx wrangler r2 bucket create jazzasso-file`
4. `npx wrangler secret put SEGRETO`: una frase casuale di almeno 32 caratteri. Cifra chiavi e token dei collegamenti: se la perdi, vanno ricollegati.
5. `npx wrangler d1 migrations apply jazzasso --remote`
6. `npm run build && npx wrangler deploy`
7. Apri l'indirizzo che ti dà wrangler e crea il primo account, che diventa amministratore: ti chiede il codice di installazione, cioè il `SEGRETO` del passo 4. Così nessun altro può prenderselo prima di te.

Per aggiornare: `git pull`, poi i passi 5 e 6.

Da sapere:

- Il `SEGRETO` è anche il codice per creare l'amministratore: non salvarlo nel browser e non darlo a nessuno. Se metti JazzAsso dietro un proxy, non riscrivere l'indirizzo in `localhost`: in locale il codice non viene chiesto.
- Nel piano gratuito di Cloudflare un Worker fa al massimo 50 richieste esterne per volta. Per questo una comunicazione va al massimo a 40 persone per invio, e ogni casella porta in Inbox al massimo 10 messaggi nuovi ogni 5 minuti (gli altri al giro dopo).
- L'AI legge e smista solo le email: i messaggi di Telegram e WhatsApp entrano in "Da rispondere" senza chiamate all'AI, così nessuno può farla spendere scrivendo al bot.

### Collegamenti facoltativi

| Cosa | Segreti del Worker | Indirizzo di ritorno da registrare |
|---|---|---|
| Gmail, Drive, Calendar | `GOOGLE_ID`, `GOOGLE_SEGRETO` (progetto Google Cloud, client OAuth web) | `https://<tuo-indirizzo>/api/google/ritorno` |
| Outlook | `MS_ID`, `MS_SEGRETO` (app registrata in Microsoft Entra) | `https://<tuo-indirizzo>/api/microsoft/ritorno` |
| Telegram, WhatsApp | nessuno: il token si mette in Impostazioni | il webhook lo imposta JazzAsso |

In locale gli stessi valori vanno in `.dev.vars` (mai nel repo). La posta si controlla ogni 5 minuti con un Cron del Worker.

## Inbox unica con le altre app Jazz

Il protocollo è in [PROTOCOLLO-POSTA.md](PROTOCOLLO-POSTA.md).

## Limiti di questa versione

- Niente pagamenti online, app per i soci, contabilità o rendiconto.
- Niente invio automatico al RUNTS o al Registro sportivo: JazzAsso ricorda e prepara, la persona deposita.
- Le scadenze avvisano solo dentro l'app, non per email.
- Un'installazione segue un ente alla volta nell'Inbox: non c'è la vista di più enti insieme.
- Non è una consulenza: le regole vanno ricontrollate sulle fonti indicate.
