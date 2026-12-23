// Solo per i test: il database D1 su SQLite in memoria, con le migrazioni vere, e una chiamata alle API senza server.
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import app from './index.js';

export function creaProva(origine = 'https://asso.example', extra = {}) {
  const sqlite = new DatabaseSync(':memory:'), cartella = new URL('../migrations/', import.meta.url);
  for (const f of fs.readdirSync(cartella).sort()) sqlite.exec(fs.readFileSync(new URL(f, cartella), 'utf8'));
  // D1 riusa ?1 per numero: per SQLite di Node servono come parametri con nome.
  const lega = (sql, p) => /\?\d/.test(sql) ? [Object.fromEntries(p.map((x, i) => ['?' + (i + 1), x]).filter(([k]) => new RegExp('\\' + k + '(?!\\d)').test(sql)))] : p;
  const stmt = (sql, p = []) => ({
    bind: (...v) => stmt(sql, v.map(x => (typeof x === 'boolean' ? Number(x) : x))),
    async first() { return sqlite.prepare(sql).get(...lega(sql, p)) ?? null; },
    async all() { return { results: sqlite.prepare(sql).all(...lega(sql, p)) }; },
    async run() { const m = sqlite.prepare(sql).run(...lega(sql, p)); return { meta: { changes: Number(m.changes) } }; },
  });
  const DB = { prepare: sql => stmt(sql), async batch(l) { const r = []; for (const s of l) r.push(await s.all()); return r; } };
  const env = { DB, SEGRETO: 'segreto-finto-'.repeat(4), ...extra };
  // Una persona = il suo cookie. api('POST', '/org', dati, { chi, ip }) → { stato, j }
  const api = async (metodo, percorso, dati, { chi = {}, ip = '203.0.113.1', base = origine, ...opz } = {}) => {
    const r = await app.fetch(new Request(`${base}/api${percorso}`, { method: metodo, headers: { cookie: chi.cookie || '', 'cf-connecting-ip': ip, 'content-type': 'application/json' }, ...(dati !== undefined && { body: JSON.stringify(dati) }), ...opz }), env);
    const c = r.headers.get('set-cookie'); if (c) chi.cookie = c.split(';')[0];
    return { stato: r.status, j: await r.json().catch(() => null) };
  };
  return { env, sqlite, api };
}
