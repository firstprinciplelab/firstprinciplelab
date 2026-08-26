import test from 'node:test';
import assert from 'node:assert/strict';
import { ResourceBudget, RawMongoResourceBudgets } from '../../core/resource-budget.js';
import { OperationExecutionRecord, OperationPhase } from '../../core/operation-state.js';
import { DeliveryState } from '../../operation/delivery.js';
import { CommandDescriptorRegistry } from '../../core/command-descriptor.js';
import { PostAcknowledgementCoordinator } from '../../operations/post-ack.js';
import { DestructiveIntent, assertDestructiveIntent } from '../../operations/destructive-intent.js';

test('hierarchical byte budgets reserve and release every level exactly once', () => {
  const root = new ResourceBudget({ name: 'client', limitBytes: 100 });
  const child = root.child('pool', 80);
  const reservation = child.reserve(60, 'frame');
  assert.equal(root.used, 60);
  assert.equal(child.used, 60);
  assert.equal(reservation.release(), true);
  assert.equal(reservation.release(), false);
  assert.equal(root.used, 0);
  assert.equal(child.used, 0);
  assert.equal(child.tryReserve(81, 'oversized').accepted, false);
  assert.equal(root.used, 0);

  const hierarchy = new RawMongoResourceBudgets({ clientMemoryLimitBytes: 256, defaultChildLimitBytes: 128 });
  const frame = hierarchy.child('server:a').reserve(100, 'inbound-frame');
  assert.equal(hierarchy.snapshot().client.used, 100);
  frame.release();
  assert.equal(hierarchy.snapshot().client.used, 0);
});

test('operation ledger prohibits retry after acknowledgement or uncertain delivery', () => {
  const context = { operationId: 'op-1', commandName: 'update', phase: null, delivery: DeliveryState.NOT_ADMITTED };
  const record = new OperationExecutionRecord(context);
  record.begin().beginAttempt(0).checkedOut('mongo:27017', 7).writing().serverResult().acknowledge();
  assert.equal(record.phaseName, OperationPhase.ACKNOWLEDGED);
  assert.equal(record.committed, true);
  assert.equal(record.retryProhibited, true);
  assert.equal(record.retry(new Error('late failure')), false);
  assert.throws(() => record.assertRetryAllowed(), /retry is prohibited/i);
  record.startPostAck().complete();
  assert.equal(record.snapshot().phase, OperationPhase.COMPLETED);

  const unknownContext = { operationId: 'op-2', commandName: 'insert', phase: null, delivery: DeliveryState.NOT_ADMITTED };
  const unknown = new OperationExecutionRecord(unknownContext);
  unknown.begin().beginAttempt().checkedOut('mongo:27017', 8).writing().deliveredUnknown();
  assert.equal(unknown.outcomeUnknown, true);
  assert.equal(unknown.retryProhibited, true);
  assert.equal(unknown.retry(new Error('network')), false);
});

test('strict command descriptors reject unknown commands and classify built-ins consistently', () => {
  const registry = new CommandDescriptorRegistry({ profile: 'strict' });
  const insert = registry.classify('insert', { documents: [{}, {}] }, { writeConcern: { w: 1 } });
  assert.equal(insert.write, true);
  assert.equal(insert.retryableWrite, true);
  assert.deepEqual(insert.statementIds, [0, 1]);
  assert.throws(() => registry.classify('vendorExperimentalCommand', {}), /no registered descriptor/i);
  registry.register('vendorExperimentalCommand', { category: 'read', read: true, idempotent: true });
  assert.equal(registry.classify('vendorExperimentalCommand', {}).registered, true);
  registry.freeze();
  assert.throws(() => registry.register('anotherCommand', {}), /frozen/i);
});

test('post-ack failures preserve committed outcome and never become retryable database failures', async () => {
  const context = {
    operationId: 'op-post', correlationId: 'corr', commandName: 'update', dbName: 'app',
    delivery: DeliveryState.ACKNOWLEDGED,
    execution: { committed: true, postAckFailures: [] },
    retryHistory: [],
  };
  const coordinator = new PostAcknowledgementCoordinator({ policy: 'propagate' });
  await assert.rejects(
    coordinator.run({ ok: 1 }, context, [{ kind: 'cache', run: async () => { throw new Error('cache unavailable'); } }]),
    (error) => error.code === 'RAWMONGO_CACHE_INVALIDATION_ERROR' && error.committed === true && error.retryable === false,
  );
  assert.equal(context.execution.postAckFailures.length, 1);

  const isolated = await coordinator.run({ ok: 1 }, context, [{ kind: 'observer', policy: 'isolate', run: () => { throw new Error('observer'); } }], { policy: 'isolate' });
  assert.deepEqual(isolated, { ok: 1 });

  const collected = await coordinator.run({ ok: 1 }, context, [{ kind: 'codec', policy: 'collect', run: () => { throw new Error('codec'); } }], { policy: 'collect' });
  assert.equal(collected.committed, true);
  assert.equal(collected.postCommit.failures[0].code, 'RAWMONGO_RESULT_CODEC_ERROR');
});

test('destructive intent is scoped, expiring, and auditable', () => {
  const events = [];
  const client = { options: { profile: 'strict', destructiveIntentPolicy: 'require' }, emit: (name, value) => events.push([name, value]), flightRecorder: { record() {} } };
  assert.throws(() => assertDestructiveIntent({ broad: true, client, operation: 'deleteMany', namespace: 'app.users' }), /requires a DestructiveIntent/i);
  const intent = new DestructiveIntent({ reason: 'GDPR retention', actor: 'admin:1', operation: 'deleteMany', namespace: 'app.users', ttlMS: 10_000 });
  assert.equal(assertDestructiveIntent({ broad: true, client, operation: 'deleteMany', namespace: 'app.users', intent }), intent);
  assert.equal(events[0][0], 'destructiveOperation');
  assert.throws(() => intent.assert({ operation: 'updateMany', namespace: 'app.users' }), /scoped to/);
  const expired = new DestructiveIntent({ reason: 'expired', actor: 'admin', issuedAt: 1, expiresAt: 2 });
  assert.throws(() => expired.assert({ now: 3 }), /expired/i);
});
