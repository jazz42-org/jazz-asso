// Prova completa su un database nuovo: schema, server su una porta a parte, prova delle API, chiusura.
// npm run prova (serve aver fatto npm run build almeno una volta)
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, existsSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const cartella = mkdtempSync(join(tmpdir(), 'jazzasso-prova-')), porta = '8791';
const wrangler = ['node_modules/wrangler/bin/wrangler.js'];
execFileSync(process.execPath, [...wrangler, 'd1', 'migrations', 'apply', 'jazzasso', '--local', '--persist-to', cartella], { stdio: 'ignore', env: { ...process.env, CI: '1' } });
// Chi ha appena scaricato il repo non ha .dev.vars: ne serve uno con un SEGRETO qualsiasi (git lo ignora).
if (!existsSync('.dev.vars')) writeFileSync('.dev.vars', `SEGRETO=${crypto.randomUUID()}${crypto.randomUUID()}\n`);
const server = spawn(process.execPath, [...wrangler, 'dev', '--port', porta, '--ip', '127.0.0.1', '--persist-to', cartella], { stdio: 'ignore' });
function fine(codice) {
  try { if (process.platform === 'win32') execFileSync('taskkill', ['/pid', String(server.pid), '/T', '/F'], { stdio: 'ignore' }); else server.kill(); } catch {}
  try { rmSync(cartella, { recursive: true, force: true }); } catch {}
  process.exit(codice ?? 1);
}
for (let i = 0; ; i++) {
  try { const r = await fetch(`http://127.0.0.1:${porta}/api/auth/io`); if (r.ok) break; } catch {}
  if (i > 60) { console.error('Il server non parte.'); fine(1); }
  await new Promise(r => setTimeout(r, 1000));
}
// La cartella del database serve alla prova per scrivere connettori finti (webhook con firma vera, senza Telegram e Meta).
const prova = spawn(process.execPath, ['prove/api.mjs', `http://127.0.0.1:${porta}`, cartella], { stdio: 'inherit' });
prova.on('exit', fine);
