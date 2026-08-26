#!/usr/bin/env node
'use strict';

import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const root = path.resolve(process.argv[2] || process.cwd());
const modules = {
  root: 'index.js',
  core: 'public/core.js',
  driver: 'public/driver.js',
  orm: 'public/orm.js',
  migrations: 'public/migrations.js',
  observability: 'public/observability.js',
  enterprise: 'public/enterprise.js',
};
const loaded = {};
for (const [name, relative] of Object.entries(modules)) loaded[name] = await import(pathToFileURL(path.join(root, relative)).href);
const required = [
  'MongoClient','Db','Collection','Model','QueryBuilder','WireProtocol','ClientSession','GridFSBucket',
  'OperationExecutionRecord','CommandDescriptorRegistry','RawMongoResourceBudgets','PostAcknowledgementCoordinator',
  'ModelDefinition','QueryAst','WritePlan','RawMongoManager','FieldProtector','RawMongoTypeGenerator',
  'RawMongoAuditChain','RawMongoAuditLedger','UnitOfWork','OutboxDispatcher',
  'SchemaManifest','OnlineMigrationCoordinator','DurableBackfillJob','DeploymentCompatibilityBarrier',
  'RawMongoMetrics','RawMongoTracer','RawMongoFlightRecorder','rawMongoHealth',
  'RawMongoHealthCommand','RawMongoAuditVerifyCommand','RawMongoOutboxStatusCommand','RawMongoTypesCommand',
];
for (const name of required) assert.ok(name in loaded.root, `root export missing: ${name}`);
assert.equal(typeof loaded.root.default, 'function', 'default MongoClient export missing');
for (const [name, module] of Object.entries(loaded)) assert.ok(Object.keys(module).length > 0, `${name} public module is empty`);
process.stdout.write(`Validated ${Object.keys(modules).length} public entrypoints and ${required.length} enterprise symbols: OK\n`);
