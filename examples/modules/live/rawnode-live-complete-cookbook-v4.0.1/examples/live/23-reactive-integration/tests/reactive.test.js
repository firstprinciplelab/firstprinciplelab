'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { LiveReactiveAdapter } from '#rawnode-live/browser';

function signal(initial) {
  let current = initial;
  function accessor(...args) { if (args.length) current = args[0]; return current; }
  accessor.set = (value) => { current = value; return current; };
  return accessor;
}

test('Reactive adapter keeps local state separate from projected server state', async () => {
  const graph = { resolve: () => ({ id: 'c1', root: {} }), get: () => ({ id: 'c1', root: {} }) };
  const capabilities = { load: async () => ({ signal, computed: (fn) => fn, effect: () => () => {}, batch: (fn) => fn() }) };
  const adapter = new LiveReactiveAdapter({ graph, capabilities });
  const record = await adapter.attach('c1', { local: { tab: 'a' } });
  await adapter.setLocalState('c1', 'tab', 'b');
  assert.equal((await adapter.localState('c1')).tab, 'b');
  adapter.project('c1', { authorized: true });
  assert.equal(record.server().authorized, true);
  assert.equal(record.local().authorized, undefined, 'server projection does not overwrite local state');
  adapter.close();
});
