// Posta: costruire un'email (MIME) da mandare con l'API di Gmail, leggere quelle che arrivano, decidere le risposte automatiche.
const enc = new TextEncoder();
const b64 = byte => { let s = ''; for (let i = 0; i < byte.length; i += 0x8000) s += String.fromCharCode(...byte.subarray(i, i + 0x8000)); return btoa(s); };
export const b64url = byte => b64(byte).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const daB64url = s => Uint8Array.from(atob(String(s).replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
// Intestazioni con accenti o altre lingue: RFC 2047, UTF-8 in base64.
const intestazione = s => /^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${b64(enc.encode(s))}?=`;
const pulisci = s => String(s ?? '').replace(/[\r\n]+/g, ' ').trim(); // niente a capo: nessuno può aggiungere intestazioni
const righe76 = s => s.replace(/.{1,76}/g, '$&\r\n');

// { da, a, oggetto, testo, rispondeA, riferimenti, allegati: [{ nome, mime, byte }] } -> testo MIME
export function costruisciEmail({ da, a, cc, oggetto, testo, rispondeA, riferimenti, allegati = [] }, confine = 'jazz' + Math.random().toString(36).slice(2)) {
  const h = [`From: ${pulisci(da)}`, `To: ${pulisci(a)}`, ...(cc ? [`Cc: ${pulisci(cc)}`] : []), `Subject: ${intestazione(pulisci(oggetto))}`, 'MIME-Version: 1.0',
    ...(rispondeA ? [`In-Reply-To: ${pulisci(rispondeA)}`, `References: ${pulisci(riferimenti || rispondeA)}`] : [])];
  const corpo = righe76(b64(enc.encode(testo || '')));
  if (!allegati.length) return [...h, 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', corpo].join('\r\n');
  const parti = [`--${confine}`, 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', corpo];
  for (const f of allegati) {
    const nome = intestazione(pulisci(f.nome).replace(/"/g, ''));
    parti.push(`--${confine}`, `Content-Type: ${pulisci(f.mime) || 'application/octet-stream'}; name="${nome}"`, `Content-Disposition: attachment; filename="${nome}"`, 'Content-Transfer-Encoding: base64', '', righe76(b64(f.byte)));
  }
  parti.push(`--${confine}--`, '');
  return [...h, `Content-Type: multipart/mixed; boundary="${confine}"`, '', ...parti].join('\r\n');
}

// Un messaggio di Gmail (format=full) -> i campi che servono all'inbox.
export function leggiGmail(m) {
  const hs = Object.fromEntries((m.payload?.headers || []).map(x => [x.name.toLowerCase(), x.value]));
  const testi = { plain: '', html: '' }, allegati = [];
  const giro = p => {
    if (p.filename && p.body?.attachmentId) allegati.push({ nome: p.filename, mime: p.mimeType, id: p.body.attachmentId, byte: p.body.size });
    else if (p.body?.data && (p.mimeType === 'text/plain' || p.mimeType === 'text/html')) testi[p.mimeType.slice(5)] ||= new TextDecoder().decode(daB64url(p.body.data));
    (p.parts || []).forEach(giro);
  };
  if (m.payload) giro(m.payload);
  const daRiga = hs.from || '', nome = daRiga.match(/^\s*"?([^"<]*?)"?\s*</)?.[1]?.trim(), email = (daRiga.match(/<([^>]+)>/)?.[1] || daRiga).trim().toLowerCase();
  const testo = testi.plain || testi.html.replace(/<(style|script)[\s\S]*?<\/\1>/gi, '').replace(/<br\s*\/?>|<\/p>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
  return { esterno_id: m.id, filo: `gmail:${m.threadId}`, da: email, da_nome: nome || null, a: hs.to || null, oggetto: hs.subject || '(senza oggetto)', testo: testo.trim().slice(0, 100_000),
    data: new Date(Number(m.internalDate)).toISOString().replace('T', ' ').slice(0, 19), messaggio_id: hs['message-id'] || null, allegati,
    automatico: /auto-(generated|replied)/i.test(hs['auto-submitted'] || '') || /bulk|list|junk/i.test(hs.precedence || '') || !!hs['list-unsubscribe'] };
}

// Risposta automatica solo al primo messaggio di un filo, mai a messaggi automatici, liste o a noi stessi: niente ping-pong tra risponditori.
export function rispondereDaSoli({ primoDelFilo, automatico, da, nostri = [] }) {
  return !!primoDelFilo && !automatico && !!da && !/no-?reply|mailer-daemon|postmaster/i.test(da) && !nostri.map(x => x.toLowerCase()).includes(String(da).toLowerCase());
}

// Un messaggio di Outlook (Microsoft Graph, corpo chiesto in testo) -> i campi che servono all'inbox.
export function leggiOutlook(m) {
  const hs = Object.fromEntries((m.internetMessageHeaders || []).map(x => [x.name.toLowerCase(), x.value]));
  const da = m.from?.emailAddress || {};
  return { esterno_id: m.id, filo: `outlook:${m.conversationId}`, da: String(da.address || '').toLowerCase(), da_nome: da.name || null,
    a: (m.toRecipients || []).map(x => x.emailAddress?.address).filter(Boolean).join(', ') || null, oggetto: m.subject || '(senza oggetto)',
    testo: String(m.body?.content || m.bodyPreview || '').trim().slice(0, 100_000), data: String(m.receivedDateTime || '').replace('T', ' ').slice(0, 19),
    messaggio_id: m.internetMessageId || null, allegati: [],
    automatico: /auto-(generated|replied)/i.test(hs['auto-submitted'] || '') || /bulk|list|junk/i.test(hs.precedence || '') || !!hs['list-unsubscribe'] };
}

// Mittenti esclusi, come in JazzGrant: un indirizzo esclude quel mittente, un dominio tutti i suoi, una parola le email che l'hanno nell'oggetto.
// Chi è tra gli ammessi entra sempre. Torna il motivo dello scarto, o null.
export function escluso({ da, oggetto }, esclusi) {
  const ind = String(da || '').toLowerCase().trim(), dom = ind.split('@')[1] || '', ogg = String(oggetto || '').toLowerCase();
  const tocca = v => v.includes('@') ? ind === v : v.includes('.') ? dom === v || dom.endsWith('.' + v) : false;
  if (esclusi.filter(e => e.tipo === 'ammetti').some(e => tocca(e.valore))) return null;
  for (const { tipo, valore } of esclusi) if (tipo === 'blocca') {
    if (tocca(valore)) return 'mittente';
    if (!valore.includes('@') && !valore.includes('.') && ogg.includes(valore)) return 'parola';
  }
  return null;
}
// Cosa si può escludere: indirizzo, dominio o parola, in minuscolo.
export const valoreEscluso = v => { const x = String(v || '').trim().toLowerCase(); return x.length >= 2 && x.length <= 200 && !/\s{2,}|[<>,;]/.test(x) ? x : null; };
// La cartella di una conversazione: quella scelta a mano, altrimenti dall'ultimo messaggio.
export const cartellaDi = (scelta, ultimoVerso) => scelta || (ultimoVerso === 'esce' ? 'risposte' : 'rispondere');
