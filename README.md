# JazzAsso

Gestionale open source per associazioni: rubrica, libro soci, quote con ricevute, organi e verbali, volontari, sport e scadenze di legge (RUNTS, Registro attività sportive, 5 per mille). Fa parte di [Jazz42](https://jazz42.org). Licenza MIT.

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

Risponde con `versione`, `ente` e `persone` (id, nome, cognome, email, telefono, ruoli, consensi, aggiornata). Codice fiscale, data di nascita e indirizzo non escono mai.

## Pubblicare su Cloudflare

1. `npx wrangler d1 create jazzasso` e copia il `database_id` in `wrangler.jsonc`.
2. `npx wrangler d1 migrations apply jazzasso --remote`
3. `npm run build && npx wrangler deploy`

## Limiti di questa versione

- Niente pagamenti online, app per i soci, contabilità o rendiconto.
- Niente invio automatico al RUNTS o al Registro sportivo: JazzAsso ricorda e prepara, la persona deposita.
- Le scadenze avvisano solo dentro l'app, non per email.
- Non è una consulenza: le regole vanno ricontrollate sulle fonti indicate.
