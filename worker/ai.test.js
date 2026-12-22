import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inOrdine, chiedi } from './ai.js';
test('AI: il più economico prima, Gemini gratuito escluso, ripiego sul prossimo', async () => {
  assert.deepEqual(inOrdine({ claude: { chiave: 'k' }, gemini: { chiave: 'g' } }, 1000), ['claude/claude-haiku-5-5', 'gemini/gemini-3.1-flash-lite', 'gemini/gemini-3.8-flash', 'claude/claude-sonnet-5-5']);
  assert.deepEqual(inOrdine({ gemini: { chiave: 'g', gratuita: true } }, 1000), []);
  assert.deepEqual(inOrdine({ altro: { url: 'https://x', modello: 'llama' } }, 10), ['altro/llama']);
  assert.deepEqual(inOrdine({}, 10, 'claude/claude-sonnet-5-5'), ['claude/claude-sonnet-5-5']);
  const chiamate = [];
  globalThis.fetch = async (url, o) => { chiamate.push(url); if (url.includes('anthropic')) return new Response('{"error":{"message":"credito finito"}}', { status: 400 });
    return Response.json({ candidates: [{ content: { parts: [{ text: 'Bozza finta' }] } }] }); };
  const r = await chiedi({ claude: { chiave: 'k' }, gemini: { chiave: 'g' } }, { testo: 'ciao' });
  assert.equal(r.testo, 'Bozza finta'); assert.equal(chiamate.length, 2);
  await assert.rejects(chiedi({}, { testo: 'x' }), /non collegata/);
});
