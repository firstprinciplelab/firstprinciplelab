'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RawMongoAuditVerifyCommand,
  RawMongoConnectionsCommand,
  RawMongoHealthCommand,
  RawMongoOutboxStatusCommand,
  RawMongoDescriptorsCommand,
  RawMongoFlightCommand,
  RawMongoMetricsCommand,
  RawMongoResourcesCommand,
  RawMongoTracesCommand,
  createRawMongoCommands,
} from '../../cli/commands.js';

function fakeClient() {
  return {
    db() {
      return {
        collection() {
          return {
            async countDocuments(filter) { return ({ pending: 4, retry: 2, processing: 1, delivered: 8, 'dead-letter': 3 })[filter.status] || 0; },
            async findOne() { return { _id: 'oldest', event: 'invoice.created', status: 'pending' }; },
          };
        },
      };
    },
    async executeCommand() { return { ok: 1 }; },
    metrics() { return { counters: { commands: 4 } }; },
    exportPrometheus() { return 'rawmongo_commands_total 4\n'; },
    flight(options) { return { options, items: [{ kind: 'operationCompleted' }] }; },
    traces() { return { finished: [{ id: 1 }, { id: 2 }, { id: 3 }] }; },
    resourceBudgets: { snapshot: () => ({ client: { used: 0, highWater: 1024 } }) },
    commandDescriptors: { snapshot: () => ({ count: 23, frozen: true }) },
    diagnostics() { return { state: 'ready' }; },
    async health() { return { ok: true, liveness: { ok: true }, readiness: { ok: true }, deep: { checked: false } }; },
  };
}

test('enterprise console commands expose bounded control-plane snapshots', async () => {
  const client = fakeClient();
  assert.deepEqual(await new RawMongoMetricsCommand(client).handle({ quiet: true }), { counters: { commands: 4 } });
  assert.match(await new RawMongoMetricsCommand(client).handle({ quiet: true, prometheus: true }), /commands_total/);
  assert.equal((await new RawMongoFlightCommand(client).handle({ quiet: true, limit: 7 })).options.limit, 7);
  assert.equal((await new RawMongoTracesCommand(client).handle({ quiet: true, limit: 2 })).finished.length, 2);
  assert.equal((await new RawMongoResourcesCommand(client).handle({ quiet: true })).client.used, 0);
  assert.equal((await new RawMongoDescriptorsCommand(client).handle({ quiet: true })).frozen, true);
});

test('health, audit verification, and outbox status expose production control-plane state', async () => {
  const client = fakeClient();
  const health = await new RawMongoHealthCommand(client).handle({ quiet: true, setExitCode: false });
  assert.equal(health.readiness.ok, true);

  const audit = await new RawMongoAuditVerifyCommand(null).handle({
    quiet: true,
    ledger: { async verify(options) { return { ok: true, records: 12, stream: options.stream || 'application' }; } },
    stream: 'security',
  });
  assert.deepEqual(audit, { ok: true, records: 12, stream: 'security' });

  const outbox = await new RawMongoOutboxStatusCommand(client).handle({ quiet: true, database: 'app' });
  assert.equal(outbox.backlog, 7);
  assert.equal(outbox.counts['dead-letter'], 3);
  assert.equal(outbox.oldest._id, 'oldest');
});

test('connection command reads the application-scoped manager instead of process globals', async () => {
  const client = fakeClient();
  const manager = { snapshot: () => ({ defaultConnection: 'primary', connections: [{ name: 'primary' }] }) };
  const app = {
    resolve(key) {
      if (key === 'rawmongo.manager') return manager;
      if (['mongoClient', 'rawmongo.client', 'rawmongo'].includes(key)) return client;
      return null;
    },
  };
  const result = await new RawMongoConnectionsCommand(app).handle({ quiet: true });
  assert.equal(result.manager.defaultConnection, 'primary');
  assert.equal(result.current.state, 'ready');
});

test('command factory includes diagnostics, observability, migration, schema, and generation surfaces', () => {
  const commands = createRawMongoCommands(fakeClient());
  const names = new Set(commands.map((command) => String(command.signature).trim().split(/\s+/)[0]));
  for (const name of [
    'mongo:doctor', 'mongo:health', 'mongo:audit:verify', 'mongo:outbox:status', 'mongo:connections', 'mongo:metrics',
    'mongo:flight', 'mongo:traces', 'mongo:resources',
    'mongo:descriptors', 'mongo:types', 'mongo:migrate', 'mongo:schema:sync',
    'make:migration', 'make:schema',
  ]) assert.ok(names.has(name), `missing command: ${name}`);
});
