// Chiavi e token dei connettori, cifrati con AES-GCM. La chiave madre è il segreto SEGRETO del Worker
// (wrangler secret put SEGRETO; in locale in .dev.vars). Senza SEGRETO i connettori restano spenti.
const enc = new TextEncoder(), dec = new TextDecoder();
const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b)));
const da64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

async function chiave(env) {
  if (!env.SEGRETO || env.SEGRETO.length < 32) throw Object.assign(new Error('Manca il segreto SEGRETO del server (almeno 32 caratteri): i connettori non si possono salvare.'), { stato: 503 });
  return crypto.subtle.importKey('raw', await crypto.subtle.digest('SHA-256', enc.encode(env.SEGRETO)), 'AES-GCM', false, ['encrypt', 'decrypt']);
}
// Il contesto (per esempio "org:3:telegram") lega il dato al suo posto: copiato in un'altra riga non si apre.
export async function cifra(env, oggetto, contesto) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const c = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(contesto) }, await chiave(env), enc.encode(JSON.stringify(oggetto)));
  return `v1.${b64(iv)}.${b64(c)}`;
}
export async function decifra(env, testo, contesto) {
  const [v, iv, c] = String(testo).split('.');
  if (v !== 'v1') throw new Error('Formato del segreto sconosciuto.');
  return JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: da64(iv), additionalData: enc.encode(contesto) }, await chiave(env), da64(c))));
}
