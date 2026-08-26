'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
test('asset publisher includes Live and RawSocketClient module graphs', async () => {
  const source = await readFile(path.resolve('reference/browser/live.js'), 'utf8');
  assert.match(source, /LiveClientTransport/);
  const transport = await readFile(path.resolve('vendor/app/resources/assets/js/live/transport/LiveClientTransport.js'), 'utf8');
  assert.match(transport, /rawnode-ws\/client\/index\.js/);
});
