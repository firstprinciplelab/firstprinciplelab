'use strict';

// src/rawmongo/migration/migrator.js

import { mkdir, readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHash, randomUUID } from 'node:crypto';
import { Mongo } from '../orm/mongo.js';
import { SchemaManager } from './schema.js';
import { Deadline, abortableSleep } from '../core/deadline.js';
import { RawMongoMigrationError, normalizeMongoError } from '../errors.js';
import { OnlineMigrationCoordinator } from './online-migration.js';
import { DurableBackfillJob } from './backfill-job.js';
import { SchemaManifest } from './schema-manifest.js';

const now = () => new Date();

async function existsDirectory(directory) {
  try { return (await stat(directory)).isDirectory(); }
  catch { return false; }
}

async function checksums(filePath) {
  const raw = await readFile(filePath);
  return {
    sha256: createHash('sha256').update(raw).digest('hex'),
    sha1: createHash('sha1').update(raw).digest('hex'),
    bytes: raw.byteLength,
  };
}

function errorSummary(error) {
  return {
    name: error?.name || 'Error',
    code: error?.code || null,
    mongoCode: error?.mongoCode ?? null,
    message: error?.message || String(error),
    phase: error?.phase || null,
  };
}

function isDuplicateKey(error) {
  return Number(error?.mongoCode ?? error?.code) === 11000 || /E11000|duplicate key/i.test(String(error?.message || ''));
}

class MigrationLease {
  constructor(migrator, document, options = {}) {
    this.migrator = migrator;
    this.name = document.name;
    this.owner = document.owner;
    this.fence = Number(document.fence || 0);
    this.ttlMS = Math.max(1000, Number(options.lockTtlMS || options.lockTtlMs || 60_000));
    this.heartbeatMS = Math.max(250, Math.min(this.ttlMS / 3, Number(options.lockHeartbeatMS || options.lockHeartbeatMs || this.ttlMS / 3)));
    this.signal = options.signal || null;
    this.lost = false;
    this.closed = false;
    this.lastRenewedAt = Date.now();
    this._timer = null;
    this._renewing = null;
  }

  start() {
    if (this.closed || this._timer) return this;
    const schedule = () => {
      if (this.closed || this.lost) return;
      this._timer = setTimeout(async () => {
        this._timer = null;
        try { await this.renew(); }
        catch (error) {
          this.lost = true;
          this.migrator.logger?.error?.('RawMongo migration lease renewal failed', {
            lock: this.name, owner: this.owner, fence: this.fence,
            error: error?.message || String(error),
          });
        }
        schedule();
      }, this.heartbeatMS);
      this._timer.unref?.();
    };
    schedule();
    return this;
  }

  async renew() {
    if (this.closed) return false;
    if (this._renewing) return this._renewing;
    this._renewing = (async () => {
      this.assert();
      const expiresAt = new Date(Date.now() + this.ttlMS);
      const result = await this.migrator.lockRepo().updateOne(
        { name: this.name, owner: this.owner, fence: this.fence },
        { $set: { expires_at: expiresAt, heartbeat_at: now(), updated_at: now() } },
      );
      if (Number(result?.matchedCount || 0) !== 1) {
        this.lost = true;
        throw new RawMongoMigrationError(`Migration lock '${this.name}' was lost.`, {
          phase: 'migrationLockRenew',
          details: { owner: this.owner, fence: this.fence },
        });
      }
      this.lastRenewedAt = Date.now();
      return true;
    })();
    try { return await this._renewing; }
    finally { this._renewing = null; }
  }

  assert() {
    if (this.signal?.aborted) {
      throw new RawMongoMigrationError('Migration execution was aborted.', {
        phase: 'migrationLock', cause: this.signal.reason,
      });
    }
    if (this.lost) {
      throw new RawMongoMigrationError(`Migration lock '${this.name}' is no longer owned by this process.`, {
        phase: 'migrationLock',
        details: { owner: this.owner, fence: this.fence },
      });
    }
    return true;
  }

  snapshot() {
    return Object.freeze({
      name: this.name,
      owner: this.owner,
      fence: this.fence,
      ttlMS: this.ttlMS,
      heartbeatMS: this.heartbeatMS,
      lastRenewedAt: this.lastRenewedAt,
      lost: this.lost,
      closed: this.closed,
    });
  }

  async release() {
    if (this.closed) return false;
    this.closed = true;
    if (this._timer) clearTimeout(this._timer);
    this._timer = null;
    try {
      const result = await this.migrator.lockRepo().deleteOne({
        name: this.name,
        owner: this.owner,
        fence: this.fence,
      });
      return Number(result?.deletedCount || 0) === 1;
    } catch {
      return false;
    }
  }

  async [Symbol.asyncDispose]() { await this.release(); }
}

/**
 * Crash-visible, lease-protected RawMongo migration runner.
 * Existing constructor and run/rollback/status behavior remain compatible.
 */
export class Migrator {
  constructor(client = null, options = {}) {
    this.client = client || options.client || Mongo.client?.() || null;
    this.options = { ...(options || {}) };
    this.dbName = options.dbName || options.database || 'test';
    this.migrationsPath = path.resolve(options.path || './database/migrations');
    this.repository = options.repository || 'migrations';
    this.journalCollection = options.journalCollection || 'migration_journal';
    this.lockCollection = options.lockCollection || 'migration_locks';
    this.onlineCollection = options.onlineCollection || 'migration_online_state';
    this.backfillCollection = options.backfillCollection || 'migration_backfills';
    this.lockName = options.lockName || 'default';
    this.logger = options.logger || console;
    this.schema = options.schema instanceof SchemaManager
      ? options.schema
      : new SchemaManager(options.db || this.client, {
          dbName: this.dbName,
          profile: options.profile || this.client?.options?.profile || 'compat',
          logger: this.logger,
        });
  }

  database() {
    if (this.options.db?.collection) return this.options.db;
    if (this.client?.databaseName && typeof this.client.collection === 'function') return this.client;
    if (this.client && typeof this.client.db === 'function') return this.client.db(this.dbName);
    if (typeof Mongo.rawDb === 'function') return Mongo.rawDb(this.dbName);
    throw new RawMongoMigrationError('Migrator requires a RawMongo client or Db instance.', {
      phase: 'migrationResolveDatabase', details: { dbName: this.dbName },
    });
  }

  collection(name) { return this.database().collection(name); }
  repo() { return this.collection(this.repository); }
  journalRepo() { return this.collection(this.journalCollection); }
  lockRepo() { return this.collection(this.lockCollection); }
  onlineRepo() { return this.collection(this.onlineCollection); }
  backfillRepo() { return this.collection(this.backfillCollection); }

  createOnlineCoordinator(options = {}) {
    return new OnlineMigrationCoordinator({ repository: options.repository || this.onlineRepo(), barrier: options.barrier || this.options.deploymentBarrier, logger: options.logger || this.logger, owner: options.owner });
  }

  createBackfill(options = {}) {
    return new DurableBackfillJob({ ...options, repository: options.repository || this.backfillRepo() });
  }

  schemaManifest(input = {}, options = {}) {
    return new SchemaManifest(input, { database: options.database || this.dbName, application: options.application, buildId: options.buildId });
  }

  async run(options = {}) {
    const settings = { ...this.options, ...options };
    await this.ensureRepoExists();
    if (settings.deploymentBarrier && settings.targetSchema != null) {
      await settings.deploymentBarrier.assertCompatible(settings.targetSchema, settings.barrierOptions || {});
    }
    if (settings.lock === false) return this._runUnlocked(settings, null);
    return this.withLock((lease) => this._runUnlocked(settings, lease), settings);
  }

  async _runUnlocked(options = {}, lease = null) {
    await mkdir(this.migrationsPath, { recursive: true });
    const ran = await this.ranDetailed();
    const files = await this.files();
    const pending = files.filter((file) => !ran.has(file.name));

    if (!pending.length) {
      this.logger.info?.('Nothing to migrate.');
      return { ok: true, migrated: [], batch: await this.currentBatch() };
    }

    const batch = await this.nextBatch();
    const migrated = [];
    for (const file of pending) {
      lease?.assert();
      if (options.dryRun) {
        migrated.push({ migration: file.name, batch, checksum: file.checksum, dryRun: true });
        continue;
      }
      migrated.push(await this._applyMigration(file, batch, options, lease));
    }
    return { ok: true, migrated, batch, lock: lease?.snapshot?.() || null };
  }

  async _applyMigration(file, batch, options, lease) {
    const executionId = randomUUID();
    const startedAt = now();
    const context = this._migrationContext(file, batch, options, lease, executionId);
    this.logger.info?.(`Migrating: ${file.name}`);

    await this.journalRepo().updateOne(
      { migration: file.name, execution_id: executionId },
      {
        $set: {
          migration: file.name,
          execution_id: executionId,
          state: 'running-up',
          batch,
          checksum: file.checksum,
          checksum_sha1: file.legacyChecksum,
          checksum_algorithm: 'sha256',
          owner: lease?.owner || null,
          fence: lease?.fence || null,
          started_at: startedAt,
          updated_at: startedAt,
        },
      },
      { upsert: true },
    );

    try {
      const instance = await this.importMigration(file.path, context);
      if (!instance || typeof instance.up !== 'function') {
        throw new RawMongoMigrationError(`Migration ${file.name} must export a class/object with up().`);
      }
      await instance.up(context);
      lease?.assert();
      const completedAt = now();
      const durationMS = completedAt.getTime() - startedAt.getTime();

      await this.repo().updateOne(
        { migration: file.name },
        {
          $set: {
            migration: file.name,
            batch,
            checksum: file.checksum,
            checksum_sha1: file.legacyChecksum,
            checksum_algorithm: 'sha256',
            state: 'applied',
            ran_at: completedAt,
            duration_ms: durationMS,
            execution_id: executionId,
          },
        },
        { upsert: true },
      );
      await this.journalRepo().updateOne(
        { migration: file.name, execution_id: executionId },
        { $set: { state: 'applied', completed_at: completedAt, updated_at: completedAt, duration_ms: durationMS } },
      );
      this.logger.info?.(`Migrated: ${file.name}`);
      return { migration: file.name, batch, checksum: file.checksum, durationMS, executionId };
    } catch (error) {
      const normalized = normalizeMongoError(error, {
        phase: 'migrationUp', details: { migration: file.name, batch, executionId },
      });
      const failedAt = now();
      await this.journalRepo().updateOne(
        { migration: file.name, execution_id: executionId },
        { $set: { state: 'failed', failed_at: failedAt, updated_at: failedAt, error: errorSummary(normalized) } },
      ).catch(() => {});
      throw new RawMongoMigrationError(`Migration ${file.name} failed: ${normalized.message}`, {
        cause: normalized,
        phase: 'migrationUp',
        details: { migration: file.name, batch, executionId },
      });
    }
  }

  async rollback(options = {}) {
    const settings = { ...this.options, ...options };
    await this.ensureRepoExists();
    if (settings.lock === false) return this._rollbackUnlocked(settings, null);
    return this.withLock((lease) => this._rollbackUnlocked(settings, lease), settings);
  }

  async _rollbackUnlocked(options = {}, lease = null) {
    const steps = Math.max(1, Number(options.steps ?? 1) | 0);
    const batches = await this.batchesToRollback(steps);
    if (!batches.length) return { ok: true, rolledBack: [] };
    const records = await this.repo().find({ batch: { $in: batches } }).sort({ batch: -1, migration: -1 }).toArray();
    const rolledBack = [];

    for (const record of records) {
      lease?.assert();
      const filePath = path.join(this.migrationsPath, record.migration);
      if (options.dryRun) {
        rolledBack.push({ migration: record.migration, batch: record.batch, dryRun: true });
        continue;
      }
      rolledBack.push(await this._revertMigration(record, filePath, options, lease));
    }
    return { ok: true, rolledBack, lock: lease?.snapshot?.() || null };
  }

  async _revertMigration(record, filePath, options, lease) {
    const executionId = randomUUID();
    const startedAt = now();
    const file = { name: record.migration, path: filePath, checksum: record.checksum, legacyChecksum: record.checksum_sha1 };
    const context = this._migrationContext(file, record.batch, options, lease, executionId);
    this.logger.info?.(`Rolling back: ${record.migration}`);
    await this.journalRepo().insertOne({
      migration: record.migration,
      execution_id: executionId,
      state: 'running-down',
      batch: record.batch,
      owner: lease?.owner || null,
      fence: lease?.fence || null,
      started_at: startedAt,
      updated_at: startedAt,
    });

    try {
      const instance = await this.importMigration(filePath, context);
      if (!instance || typeof instance.down !== 'function') {
        throw new RawMongoMigrationError(`Migration ${record.migration} must export a class/object with down().`);
      }
      await instance.down(context);
      lease?.assert();
      await this.repo().deleteOne({ migration: record.migration });
      const completedAt = now();
      const durationMS = completedAt.getTime() - startedAt.getTime();
      await this.journalRepo().updateOne(
        { migration: record.migration, execution_id: executionId },
        { $set: { state: 'rolled-back', completed_at: completedAt, updated_at: completedAt, duration_ms: durationMS } },
      );
      this.logger.info?.(`Rolled back: ${record.migration}`);
      return { migration: record.migration, batch: record.batch, durationMS, executionId };
    } catch (error) {
      const normalized = normalizeMongoError(error, { phase: 'migrationDown' });
      const failedAt = now();
      await this.journalRepo().updateOne(
        { migration: record.migration, execution_id: executionId },
        { $set: { state: 'failed-down', failed_at: failedAt, updated_at: failedAt, error: errorSummary(normalized) } },
      ).catch(() => {});
      throw new RawMongoMigrationError(`Rollback ${record.migration} failed: ${normalized.message}`, {
        cause: normalized,
        phase: 'migrationDown',
        details: { migration: record.migration, batch: record.batch, executionId },
      });
    }
  }

  _migrationContext(file, batch, options, lease, executionId) {
    return Object.freeze({
      app: options.app || null,
      client: this.client,
      db: this.database(),
      database: this.database(),
      dbName: this.dbName,
      Schema: this.schema,
      schema: this.schema,
      migrator: this,
      migration: file.name,
      batch,
      executionId,
      signal: options.signal || null,
      lock: lease,
      assertLock: () => lease?.assert() ?? true,
      online: (definition, onlineOptions = {}) => this.createOnlineCoordinator(onlineOptions).run(definition, {
        app: options.app || null,
        client: this.client,
        db: this.database(),
        database: this.database(),
        dbName: this.dbName,
        Schema: this.schema,
        schema: this.schema,
        migrator: this,
        migration: file.name,
        batch,
        executionId,
        signal: options.signal || null,
        lock: lease,
      }, onlineOptions),
      backfill: (backfillOptions = {}) => this.createBackfill({ ...backfillOptions, lease }).run({ signal: options.signal, ...backfillOptions }),
      schemaManifest: (input = {}, manifestOptions = {}) => this.schemaManifest(input, manifestOptions),
    });
  }

  async reset(options = {}) {
    const batches = await this.repo().find({}).project({ batch: 1 }).sort({ batch: -1 }).toArray();
    const unique = [...new Set(batches.map((row) => row.batch))];
    return this.rollback({ ...options, steps: Math.max(1, unique.length) });
  }

  async refresh(options = {}) {
    const rolledBack = await this.reset(options);
    const migrated = await this.run(options);
    return { ok: rolledBack.ok && migrated.ok, rolledBack: rolledBack.rolledBack, migrated: migrated.migrated };
  }

  async status() {
    await this.ensureRepoExists();
    const ran = await this.ranDetailed();
    const journals = await this.latestJournalStates();
    const files = await this.files();
    return files.map((file) => {
      const record = ran.get(file.name);
      const checksumChanged = !!record?.checksum
        && record.checksum !== file.checksum
        && record.checksum !== file.legacyChecksum
        && record.checksum_sha1 !== file.legacyChecksum;
      return {
        migration: file.name,
        ran: !!record,
        state: record?.state || journals.get(file.name)?.state || 'pending',
        batch: record?.batch ?? null,
        checksum: file.checksum,
        checksumAlgorithm: 'sha256',
        checksumChanged,
        ran_at: record?.ran_at ?? null,
        lastExecution: journals.get(file.name) || null,
      };
    });
  }

  async validateChecksums(options = {}) {
    const status = await this.status();
    const changed = status.filter((entry) => entry.checksumChanged);
    if (changed.length && options.throw !== false) {
      throw new RawMongoMigrationError('One or more applied migration files have changed.', {
        phase: 'migrationChecksum', details: { changed },
      });
    }
    return { ok: changed.length === 0, changed };
  }

  async latestJournalStates() {
    const rows = await this.journalRepo().find({}).sort({ updated_at: -1 }).toArray();
    const output = new Map();
    for (const row of rows) if (!output.has(row.migration)) output.set(row.migration, row);
    return output;
  }

  async ensureRepoExists() {
    const tasks = [
      this.repo().createIndex({ migration: 1 }, { unique: true, name: 'migration_unique' }),
      this.repo().createIndex({ batch: 1 }, { name: 'migration_batch' }),
      this.journalRepo().createIndex({ migration: 1, updated_at: -1 }, { name: 'migration_journal_timeline' }),
      this.journalRepo().createIndex({ execution_id: 1 }, { unique: true, name: 'migration_journal_execution' }),
      this.journalRepo().createIndex({ state: 1, updated_at: 1 }, { name: 'migration_journal_state' }),
      this.onlineRepo().createIndex({ migration_id: 1 }, { unique: true, name: 'migration_online_identity' }),
      this.onlineRepo().createIndex({ state: 1, updated_at: -1 }, { name: 'migration_online_state' }),
      this.backfillRepo().createIndex({ backfill_id: 1 }, { unique: true, name: 'migration_backfill_identity' }),
      this.backfillRepo().createIndex({ state: 1, updated_at: -1 }, { name: 'migration_backfill_state' }),
      this.lockRepo().createIndex({ name: 1 }, { unique: true, name: 'migration_lock_name' }),
      this.lockRepo().createIndex({ expires_at: 1 }, { name: 'migration_lock_expiry' }),
    ];
    await Promise.all(tasks.map((task) => Promise.resolve(task).catch(() => {})));
  }

  async ran() { return new Set((await this.repo().find({}).project({ migration: 1 }).toArray()).map((row) => row.migration)); }
  async ranDetailed() { return new Map((await this.repo().find({}).toArray()).map((row) => [row.migration, row])); }

    async files() {
    if (!(await existsDirectory(this.migrationsPath))) {
      await mkdir(this.migrationsPath, { recursive: true });
    }

    // const names = (await readdir(this.migrationsPath))
    //   .filter((file) => {
    //     const name = String(file || '');

    //     // Files prefixed with "_" or "." are migration-support files,
    //     // private helpers, editor metadata, or other non-migration sources.
    //     if (!name || name.startsWith('_') || name.startsWith('.')) {
    //       return false;
    //     }

    //     return name.endsWith('.js') || name.endsWith('.mjs');
    //   })
    //   .sort();

        const names = (await readdir(this.migrationsPath))
      .filter((file) => {
        const name = String(file || '');

        /*
         * Migration directories may contain private helpers, metadata, and
         * export barrels. These files are support sources, not independently
         * executable migrations.
         *
         * Numbered/named migration files remain backward compatible; only
         * conventional non-migration filenames are reserved here.
         */
        if (
          !name
          || name.startsWith('_')
          || name.startsWith('.')
          || name === 'index.js'
          || name === 'index.mjs'
        ) {
          return false;
        }

        return name.endsWith('.js') || name.endsWith('.mjs');
      })
      .sort();

    const output = [];

    for (const name of names) {
      const filePath = path.join(this.migrationsPath, name);
      const digest = await checksums(filePath);

      output.push({
        name,
        path: filePath,
        checksum: digest.sha256,
        legacyChecksum: digest.sha1,
        bytes: digest.bytes,
      });
    }

    return output;
  }

  async importMigration(filePath, context = {}) {
    const information = await stat(filePath);
    const module = await import(`${pathToFileURL(filePath).href}?v=${information.mtimeMs}`);
    const Exported = module.default || module.Migration || module;
    if (typeof Exported === 'function') return new Exported(context.Schema, context);
    return Exported;
  }

  async currentBatch() { return (await this.repo().find({}).sort({ batch: -1 }).limit(1).toArray())[0]?.batch || 0; }
  async nextBatch() { return (await this.currentBatch()) + 1; }

  async batchesToRollback(steps) {
    const rows = await this.repo().find({}).project({ batch: 1 }).sort({ batch: -1 }).toArray();
    const output = [];
    const seen = new Set();
    for (const row of rows) {
      if (seen.has(row.batch)) continue;
      seen.add(row.batch);
      output.push(row.batch);
      if (output.length >= steps) break;
    }
    return output;
  }

  async acquireLock(options = {}) {
    const ttlMS = Math.max(1000, Number(options.lockTtlMS ?? options.lockTtlMs ?? 60_000));
    const waitMS = Math.max(0, Number(options.lockWaitMS ?? options.lockWaitMs ?? 0));
    const retryMS = Math.max(10, Number(options.lockRetryMS ?? options.lockRetryMs ?? 250));
    const owner = options.lockOwner || `${process.pid}:${randomUUID()}`;
    const deadline = Deadline.from({ timeoutMS: waitMS, signal: options.signal });

    for (;;) {
      const timestamp = now();
      try {
        const document = await this.lockRepo().findOneAndUpdate(
          {
            name: this.lockName,
            $or: [
              { expires_at: { $lte: timestamp } },
              { expires_at: null },
              { owner },
            ],
          },
          {
            $set: {
              name: this.lockName,
              owner,
              expires_at: new Date(Date.now() + ttlMS),
              heartbeat_at: timestamp,
              updated_at: timestamp,
            },
            $inc: { fence: 1 },
            $setOnInsert: { created_at: timestamp },
          },
          { upsert: true, returnDocument: 'after' },
        );
        if (document?.owner === owner) {
          return new MigrationLease(this, document, { ...options, lockTtlMS: ttlMS }).start();
        }
      } catch (error) {
        if (!isDuplicateKey(error)) throw error;
      }

      if (waitMS <= 0) {
        const existing = await this.lockRepo().findOne({ name: this.lockName }).catch(() => null);
        throw new RawMongoMigrationError(`Migration lock '${this.lockName}' is already held.`, {
          phase: 'migrationLockAcquire',
          details: {
            owner: existing?.owner || null,
            fence: existing?.fence || null,
            expiresAt: existing?.expires_at || null,
          },
        });
      }
      deadline.throwIfExpired('migrationLockAcquire');
      await abortableSleep(Math.min(retryMS, Math.max(1, deadline.remainingMS())), { deadline, signal: deadline.signal, phase: 'migrationLockBackoff' });
    }
  }

  async withLock(callback, options = {}) {
    const lease = await this.acquireLock(options);
    try { return await callback(lease); }
    finally { await lease.release(); }
  }

  static async run(client = null, options = {}) { return new Migrator(client, options).run(options); }
  static async rollback(client = null, options = {}) { return new Migrator(client, options).rollback(options); }
  static async status(client = null, options = {}) { return new Migrator(client, options).status(); }
}

export { MigrationLease };
