'use strict';

import { assert, isMain, print, withMemory } from '../_shared.mjs';

export async function main() {
    await withMemory(async (client) => {
  const result = await client.withSession(async (session) => {
    assert.equal(session.inTransaction, false);
    return { sessions: client.capabilities().sessions };
  });
  assert.deepEqual(result, { sessions: true });
  print('sessions', result);
});
  }

  if (isMain(import.meta.url)) await main();
