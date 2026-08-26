'use strict';

import { randomUUID } from 'node:crypto';
import { RawMongoMigrationError } from '../errors.js';

/** Coordinates rolling application builds with schema contract versions. */
export class DeploymentCompatibilityBarrier {
  constructor(collection, options = {}) {
    if (!collection) throw new TypeError('DeploymentCompatibilityBarrier requires a collection.');
    this.collection = collection;
    this.instanceId = options.instanceId || `${process.pid}:${randomUUID()}`;
    this.application = options.application || 'rawnode';
    this.buildId = options.buildId || process.env.RAWNODE_BUILD_ID || 'development';
    this.minimumSchema = Number(options.minimumSchema ?? 0);
    this.maximumSchema = Number(options.maximumSchema ?? Number.MAX_SAFE_INTEGER);
    if (!Number.isSafeInteger(this.minimumSchema) || !Number.isSafeInteger(this.maximumSchema) || this.minimumSchema < 0 || this.maximumSchema < this.minimumSchema) {
      throw new TypeError('Deployment schema compatibility range is invalid.');
    }
    this.heartbeatMS = Math.max(1_000, Number(options.heartbeatMS || 10_000));
    this.ttlMS = Math.max(this.heartbeatMS * 2, Number(options.ttlMS || 45_000));
    this.metadata = Object.freeze({ ...(options.metadata || {}) });
    this._timer = null;
    this._indexesPromise = null;
    this.lastHeartbeatAt = null;
    this.lastError = null;
  }

  ensureIndexes() {
    if (this._indexesPromise) return this._indexesPromise;
    this._indexesPromise = Promise.all([
      this.collection.createIndex({ application: 1, instance_id: 1 }, { unique: true, name: 'rawmongo_deployment_instance' }),
      this.collection.createIndex({ expires_at: 1 }, { expireAfterSeconds: 0, name: 'rawmongo_deployment_expiry' }),
      this.collection.createIndex({ application: 1, state: 1, expires_at: 1 }, { name: 'rawmongo_deployment_live' }),
      this.collection.createIndex({ application: 1, build_id: 1 }, { name: 'rawmongo_deployment_build' }),
    ]).catch((error) => { this._indexesPromise = null; throw error; });
    return this._indexesPromise;
  }

  async heartbeat(options = {}) {
    await this.ensureIndexes();
    const at = new Date();
    const metadata = { ...this.metadata, ...(options.metadata || {}) };
    await this.collection.updateOne(
      { application: this.application, instance_id: this.instanceId },
      { $set: {
        application: this.application,
        instance_id: this.instanceId,
        build_id: options.buildId || this.buildId,
        minimum_schema: options.minimumSchema ?? this.minimumSchema,
        maximum_schema: options.maximumSchema ?? this.maximumSchema,
        state: options.state || 'ready',
        metadata,
        heartbeat_at: at,
        expires_at: new Date(Date.now() + this.ttlMS),
        updated_at: at,
      }, $setOnInsert: { created_at: at } },
      { upsert: true },
    );
    this.lastHeartbeatAt = at.getTime();
    this.lastError = null;
    return this.snapshot();
  }

  start(options = {}) {
    if (this._timer) return this;
    const beat = async () => {
      try { await this.heartbeat(options); }
      catch (error) { this.lastError = { at: Date.now(), code: error?.code || null, message: error?.message || String(error) }; options.onError?.(error); }
    };
    void beat();
    this._timer = setInterval(() => { void beat(); }, this.heartbeatMS);
    this._timer.unref?.();
    return this;
  }

  async assertCompatible(targetSchema, options = {}) {
    await this.ensureIndexes();
    const version = Number(targetSchema);
    if (!Number.isSafeInteger(version) || version < 0) throw new TypeError('targetSchema must be a non-negative safe integer.');
    const at = new Date();
    const rows = await this.collection.find({ application: this.application, expires_at: { $gt: at }, state: { $nin: ['draining', 'stopped'] } }).toArray();
    const incompatible = rows.filter((row) => version < Number(row.minimum_schema ?? 0) || version > Number(row.maximum_schema ?? Number.MAX_SAFE_INTEGER));
    const minimumLiveInstances = Math.max(0, Number(options.minimumLiveInstances || 0));
    if (rows.length < minimumLiveInstances) {
      throw new RawMongoMigrationError(`Deployment barrier expected at least ${minimumLiveInstances} live instance(s), but found ${rows.length}.`, {
        code: 'RAWMONGO_DEPLOYMENT_BARRIER_INSUFFICIENT_INSTANCES', phase: 'deploymentCompatibility', details: { targetSchema: version, liveInstances: rows.length, minimumLiveInstances },
      });
    }
    if (incompatible.length && options.throw !== false) {
      throw new RawMongoMigrationError(`Schema version ${version} is incompatible with ${incompatible.length} live application instance(s).`, {
        code: 'RAWMONGO_DEPLOYMENT_BARRIER_BLOCKED',
        phase: 'deploymentCompatibility',
        details: {
          targetSchema: version,
          incompatible: incompatible.map((row) => ({
            instanceId: row.instance_id,
            buildId: row.build_id,
            minimumSchema: row.minimum_schema,
            maximumSchema: row.maximum_schema,
            heartbeatAt: row.heartbeat_at,
          })),
        },
      });
    }
    return Object.freeze({ ok: incompatible.length === 0, targetSchema: version, liveInstances: rows.length, incompatible: Object.freeze(incompatible) });
  }

  async drain(metadata = {}) { return this.heartbeat({ state: 'draining', metadata }); }
  async close(options = {}) {
    if (this._timer) clearInterval(this._timer);
    this._timer = null;
    if (options.remove !== false) await this.collection.deleteOne({ application: this.application, instance_id: this.instanceId }).catch(() => {});
  }
  snapshot() {
    return Object.freeze({
      application: this.application,
      instanceId: this.instanceId,
      buildId: this.buildId,
      minimumSchema: this.minimumSchema,
      maximumSchema: this.maximumSchema,
      heartbeatMS: this.heartbeatMS,
      ttlMS: this.ttlMS,
      started: !!this._timer,
      lastHeartbeatAt: this.lastHeartbeatAt,
      lastError: this.lastError,
    });
  }
  async [Symbol.asyncDispose]() { await this.close(); }
}

export default DeploymentCompatibilityBarrier;
