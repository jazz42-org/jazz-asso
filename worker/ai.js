// AI agnostica, presa da JazzGrant (server/ai.mjs): Gemini, Claude, OpenAI, OpenRouter o un servizio compatibile con OpenAI.
// Differenza: le chiavi non sono del server ma di ogni associazione (cifrate in D1, vedi rotte/connettori.js).
// Un modello si scrive "fornitore/modello", per esempio claude/claude-haiku-5-5.
export const FORNITORI = { claude: 'Claude', openai: 'OpenAI', openrouter: 'OpenRouter', gemini: 'Gemini', altro: 'Servizio compatibile' };
// Prezzi in dollari per milione di token [entrata, uscita], come in JazzGrant (pagine ufficiali del 2026-12-19).
export const MODELLI = {
  'claude/claude-haiku-5-5': { nome: 'Claude Haiku 5.5', prezzo: [0.1, 0.5] },
  'openai/gpt-6-luna': { nome: 'GPT-6 Luna', prezzo: [0.1, 0.5] },
  'gemini/gemini-3.1-flash-lite': { nome: 'Gemini 3.1 Flash-Lite', prezzo: [0.25, 1.5] },
  'gemini/gemini-3.8-flash': { nome: 'Gemini 3.8 Flash', prezzo: [1.5, 7.5] },
  'openai/gpt-6.1-terra': { nome: 'GPT-6.1 Terra', prezzo: [1, 5] },
  'claude/claude-sonnet-5-5': { nome: 'Claude Sonnet 5.5', prezzo: [2, 10] },
};
export const dividi = m => { const i = m.indexOf('/'); return i < 0 ? ['gemini', m] : [m.slice(0, i), m.slice(i + 1)]; };
const errore = (stato, msg) => Object.assign(new Error(msg), { stato });

// chiavi: { claude: { chiave }, gemini: { chiave, gratuita }, altro: { url, chiave, modello } ... } dell'associazione.
// I modelli usabili: i noti dei fornitori con la chiave, più il modello del servizio compatibile.
export function disponibili(chiavi) {
  return [...Object.keys(MODELLI).filter(m => chiavi[dividi(m)[0]] && usabile(m, chiavi)), ...(chiavi.altro?.modello ? [`altro/${chiavi.altro.modello}`] : [])];
}
// Con la chiave gratuita di Gemini Google può usare i testi: mai per posta e dati di soci, quindi qui non si usa, nemmeno se era stata scelta.
const usabile = (m, chiavi) => !(dividi(m)[0] === 'gemini' && chiavi.gemini?.gratuita);
// Dal più economico; un modello senza prezzo (il servizio compatibile) va in fondo.
export function inOrdine(chiavi, caratteri, scelto) {
  if (scelto && scelto !== 'auto' && usabile(scelto, chiavi)) return [scelto];
  const entrata = caratteri / 3.5, uscita = 2000, costo = m => MODELLI[m] ? (entrata * MODELLI[m].prezzo[0] + uscita * MODELLI[m].prezzo[1]) / 1e6 : Infinity;
  return disponibili(chiavi).sort((a, b) => costo(a) - costo(b));
}

// Quanto può essere lunga una risposta, compreso il ragionamento del modello: per questo il doppio degli 8000 di Claude, qui sotto. Una risposta senza fine non consuma il credito dell'ente.
// Il servizio compatibile (altro) resta senza: sui modelli piccoli un tetto più alto della loro memoria fa fallire la richiesta.
const MAX_RISPOSTA = 16_000;
const compatibileOpenai = (url, tetto) => ({ chiave, m, sistema, testo }) => ({
  url, headers: chiave ? { authorization: 'Bearer ' + chiave } : {},
  body: { model: m, messages: [...(sistema ? [{ role: 'system', content: sistema }] : []), { role: 'user', content: testo }], ...tetto },
  leggi: d => d.choices?.[0]?.message?.content || '',
});
const RICHIESTA = {
  altro: x => compatibileOpenai(x.url.replace(/\/+$/, '') + '/chat/completions')(x),
  gemini: ({ chiave, m, sistema, testo }) => ({
    url: `https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, headers: { 'x-goog-api-key': chiave },
    body: { contents: [{ role: 'user', parts: [{ text: testo }] }], generationConfig: { temperature: 0.4, maxOutputTokens: MAX_RISPOSTA }, ...(sistema ? { systemInstruction: { parts: [{ text: sistema }] } } : {}) },
    leggi: d => d.candidates?.[0]?.content?.parts?.map(p => p.text).join('') || '',
  }),
  claude: ({ chiave, m, sistema, testo }) => ({
    url: 'https://api.anthropic.com/v1/messages', headers: { 'x-api-key': chiave, 'anthropic-version': '2026-10-21' },
    body: { model: m, max_tokens: 8000, ...(sistema ? { system: sistema } : {}), messages: [{ role: 'user', content: testo }], output_config: { effort: 'low' } },
    leggi: d => {
      if (d.stop_reason === 'refusal') throw errore(502, 'Claude ha rifiutato questa richiesta');
      return (d.content || []).filter(b => b.type === 'text').map(b => b.text).join('');
    },
  }),
  openai: compatibileOpenai('https://api.openai.com/v1/chat/completions', { max_completion_tokens: MAX_RISPOSTA }),
  openrouter: compatibileOpenai('https://openrouter.ai/api/v1/chat/completions', { max_tokens: MAX_RISPOSTA }),
};

// Controlla una chiave con una richiesta che non consuma token.
export async function provaChiave(fornitore, d) {
  const u = {
    claude: ['https://api.anthropic.com/v1/models', { 'x-api-key': d.chiave, 'anthropic-version': '2026-10-21' }],
    openai: ['https://api.openai.com/v1/models', { authorization: 'Bearer ' + d.chiave }],
    openrouter: ['https://openrouter.ai/api/v1/key', { authorization: 'Bearer ' + d.chiave }],
    gemini: ['https://generativelanguage.googleapis.com/v1beta/models', { 'x-goog-api-key': d.chiave }],
    altro: [String(d.url || '').replace(/\/+$/, '') + '/models', d.chiave ? { authorization: 'Bearer ' + d.chiave } : {}],
  }[fornitore];
  if (!u) throw errore(400, 'Fornitore AI sconosciuto.');
  if (fornitore === 'altro' && !/^https:\/\//.test(d.url || '')) throw errore(400, "L'indirizzo del servizio deve iniziare con https://");
  let r;
  try { r = await fetch(u[0], { headers: u[1], redirect: 'manual', signal: AbortSignal.timeout(15_000) }); await r.body?.cancel(); }
  catch { throw errore(502, "Il servizio non risponde: controlla l'indirizzo o riprova tra poco."); }
  if ([401, 403].includes(r.status) || (r.status === 400 && fornitore === 'gemini')) throw errore(400, 'Il servizio rifiuta questa chiave: controllala o creane una nuova.');
  if (!r.ok) throw errore(502, `Il servizio ha risposto con un errore (${r.status}): riprova tra poco.`);
}

// chiedi(chiavi, { sistema, testo, modello }) -> testo. Se un modello è giù o senza credito si passa al prossimo.
export async function chiedi(chiavi, o) {
  const prova = inOrdine(chiavi, (o.sistema || '').length + o.testo.length, o.modello);
  if (!prova.length && chiavi.gemini?.gratuita) throw errore(503, "La chiave gratuita di Gemini non si usa per i dati dei soci: in Impostazioni, Connettori, metti una chiave a pagamento o un altro fornitore.");
  if (!prova.length) throw errore(503, "AI non collegata: aggiungi la chiave di un fornitore in Impostazioni, Connettori.");
  for (const [i, m] of prova.entries()) {
    try { return { testo: await chiediA(chiavi, m, o), modello: MODELLI[m]?.nome || dividi(m)[1] }; }
    catch (e) { if (i === prova.length - 1) throw e; }
  }
}
async function chiediA(chiavi, spec, { sistema = '', testo }) {
  const [f, m] = dividi(spec), d = chiavi[f];
  if (!d) throw errore(503, `Manca la chiave per usare ${spec}.`);
  const q = RICHIESTA[f]({ ...d, m, sistema, testo });
  for (let tentativo = 0; tentativo < 2; tentativo++) {
    const r = await fetch(q.url, { method: 'POST', signal: AbortSignal.timeout(60_000), headers: { 'content-type': 'application/json', ...q.headers }, body: JSON.stringify(q.body) });
    if (r.status === 429 || r.status >= 500) { await r.body?.cancel(); await new Promise(ok => setTimeout(ok, 2000 * (tentativo + 1))); continue; }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw errore(502, `${FORNITORI[f]}: ${j.error?.message || r.status}`);
    return q.leggi(j);
  }
  throw errore(429, `${FORNITORI[f]} non risponde in questo momento, riprova tra un minuto.`);
}
