import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cifra, decifra } from './segreti.js';
const env = { SEGRETO: 'x'.repeat(40) };
test('cifra e decifra; contesto e segreto sbagliati non aprono', async () => {
  const c = await cifra(env, { chiave: 'sk-finta' }, 'org:1:claude');
  assert.match(c, /^v1\./); assert.ok(!c.includes('sk-finta'));
  assert.deepEqual(await decifra(env, c, 'org:1:claude'), { chiave: 'sk-finta' });
  await assert.rejects(decifra(env, c, 'org:2:claude'));
  await assert.rejects(decifra({ SEGRETO: 'y'.repeat(40) }, c, 'org:1:claude'));
  await assert.rejects(cifra({}, {}, 'x'), /SEGRETO/);
});
