// Chiamate all'API del Worker. Gli errori arrivano già in italiano dal server.
export async function api(percorso, { metodo = 'GET', dati } = {}) {
  const opz = { method: metodo, headers: {} };
  if (metodo !== 'GET') { opz.body = JSON.stringify(dati ?? {}); opz.headers['content-type'] = 'application/json'; }
  const r = await fetch('/api' + percorso, opz);
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.errore || `Errore ${r.status}`);
  return d;
}
