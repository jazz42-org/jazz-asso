import { test } from 'node:test';
import assert from 'node:assert/strict';
import { uguali } from './auth.js';

test('confronto a tempo costante: uguali solo se identici, mai con un valore mancante', async () => {
  assert.equal(await uguali('segreto-lungo', 'segreto-lungo'), true);
  assert.equal(await uguali('segreto-lungo', 'segreto-lungo!'), false);
  assert.equal(await uguali('', ''), true);
  assert.equal(await uguali(null, 'x'), false);
  assert.equal(await uguali(undefined, undefined), false);
});
