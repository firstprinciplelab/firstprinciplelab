'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { Pipeline } from '../../src/support/Pipeline.js';
import { createSupportTestApplication } from '../../src/support/testing/index.js';

test('legacy pipeline preserves onion order and passable signature', async () => {
  const { container, manager } = createSupportTestApplication();
  await manager.start();
  const order = [];
  const pipeline = new Pipeline(container)
    .send({ value: 1 })
    .through([
      async (value, next) => { order.push('a:before'); value.value++; const result = await next(); order.push('a:after'); return result; },
      async (value, next) => { order.push('b:before'); value.value++; const result = await next(); order.push('b:after'); return result; },
    ]);
  try {
    const result = await pipeline.then((value) => { order.push('destination'); return value.value; });
    assert.equal(result, 3);
    assert.deepEqual(order, ['a:before', 'b:before', 'destination', 'b:after', 'a:after']);
  } finally { await manager.close(); }
});

test('pipeline rejects double next and snapshots concurrent executions', async () => {
  const { container, manager } = createSupportTestApplication();
  await manager.start();
  try {
    const bad = new Pipeline(container).send(1).through([async (_value, next) => { await next(); return await next(); }]);
    await assert.rejects(() => bad.then((value) => value), (error) => error.code === 'SUPPORT_PIPELINE_NEXT_CALLED_MULTIPLE_TIMES');

    const pipeline = new Pipeline(container).through([async (value, next) => { await Promise.resolve(); return next(); }]);
    const first = pipeline.send('first').then((value) => value);
    const second = pipeline.send('second').then((value) => value);
    assert.deepEqual(await Promise.all([first, second]), ['first', 'second']);
  } finally { await manager.close(); }
});


test('thenReturn and compiled plans preserve the legacy passable result', async () => {
  const { container, manager } = createSupportTestApplication();
  await manager.start();
  try {
    const passable = { value: 7 };
    const pipeline = new Pipeline(container).send(passable).through([]);
    assert.equal(await pipeline.thenReturn(), passable);

    const plan = pipeline.plan((value) => value.value * 2);
    assert.equal(await plan.run(passable), 14);
    assert.equal(await plan.compile()(passable), 14);
  } finally { await manager.close(); }
});
