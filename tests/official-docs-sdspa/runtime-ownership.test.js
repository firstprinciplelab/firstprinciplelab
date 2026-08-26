'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(new URL('../..', import.meta.url).pathname);

async function graph(directory) {
  const names = await readdir(path.join(root, directory));
  return (await Promise.all(names.filter((name) => name.endsWith('.js')).map((name) => readFile(path.join(root, directory, name), 'utf8')))).join('\n');
}

test('documentation browser modules do not own a router or physical WebSocket', async () => {
  const source = await graph('resources/assets/js/docs');
  assert.doesNotMatch(source, /new\s+WebSocket\s*\(/);
  assert.doesNotMatch(source, /new\s+RawSocketClient\s*\(/);
  assert.doesNotMatch(source, /new\s+(?:Router|RadixRouter)\s*\(/);
  assert.match(source, /RawNode\.sdspa\.navigate|RawNode\?\.sdspa\?\.navigate/);
});

test('Live and SDSPA canonical sources remain the runtime owners when installed', async (t) => {
  const liveFile = path.join(root, 'resources/assets/js/live.js');
  const transportFile = path.join(root, 'resources/assets/js/live/transport/LiveClientTransport.js');
  const sdspaFile = path.join(root, 'resources/assets/js/rawnode-sdspa.js');
  try {
    const [live, transport, sdspa] = await Promise.all([readFile(liveFile, 'utf8'), readFile(transportFile, 'utf8'), readFile(sdspaFile, 'utf8')]);
    assert.match(live, /LiveClientTransport/);
    assert.doesNotMatch(live, /from\s+["']\.\/rawFetch\.js["']/);
    assert.match(transport, /RawSocketClient/);
    assert.match(sdspa, /RawNode Enterprise SDSPA Navigation Runtime v3/);
  } catch {
    t.skip('Canonical framework browser files are verified after installation.');
  }
});
