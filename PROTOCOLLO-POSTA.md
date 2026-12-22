# Protocollo della posta tra app Jazz

Serve ad avere un'inbox unica: JazzAsso mostra anche i messaggi di JazzGrant, JazzDonor o di un'altra JazzAsso, e da lì si risponde.

## Come si collega

1. Nell'app che dà la posta (per esempio JazzGrant) l'amministratore crea una chiave per le app con l'uso «Posta». Una chiave vale solo per gli usi scelti quando la si crea: con un altro uso le rotte rispondono `403`.
2. In JazzAsso, Ente, «Collegamenti»: nome, indirizzo (https) e chiave.
3. JazzAsso legge la posta ogni 5 minuti e con il pulsante «Controlla ora» dell'Inbox.

## Cosa deve esporre l'app che dà la posta

Ogni richiesta porta `Authorization: Bearer <chiave>`. Senza chiave valida: `401`.

### `GET /api/v1/posta?dopo=<data>`

I messaggi arrivati dopo quella data (`YYYY-MM-DD HH:MM:SS`, UTC; senza `dopo`, i più vecchi disponibili), al massimo 100, dal più vecchio.

```json
{ "messaggi": [ { "id": "123", "filo": "gmail:abc", "da": "persona@esempio.it", "da_nome": "Persona Finta", "oggetto": "Domanda", "testo": "Solo testo", "data": "2026-12-22 10:40:00" } ] }
```

- `id` unico e stabile: lo stesso messaggio letto due volte non si duplica.
- `filo` tiene insieme la conversazione; è quello che torna in `rispondi`.
- Non passare i messaggi arrivati a loro volta da altre app collegate (niente giri a vuoto).
- Un'app senza posta risponde `404`: JazzAsso lo mostra come «senza posta».

### `POST /api/v1/posta/rispondi`

```json
{ "filo": "gmail:abc", "testo": "Risposta", "oggetto": "Re: Domanda" }
```

L'app manda la risposta con il suo canale (Gmail, Outlook, WhatsApp…) e risponde `{ "id": "456" }`. Errore: `{ "errore": "…" }` con stato 4xx o 5xx.

## Chi lo fa già

| App | Dà la posta | Legge la posta degli altri |
|---|---|---|
| JazzAsso | sì | sì |
| JazzGrant | da fare | — |
| JazzDonor | da fare | — |
