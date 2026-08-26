'use strict';

const { ByteUtils } = require('../../utils/byte-utils');
const { NumberUtils } = require('../../utils/number-utils');
const { serializeDocument } = require('../../parser/serializer');
const { serializeInto: serializeIntoFast } = require('../../parser/serializer-fast');
const { internalDeserialize } = require('../../parser/deserializer');
const { internalDeserialize: internalDeserializeFast } = require('../../parser/deserializer-fast');
const { internalCalculateObjectSize } = require('../../parser/calculate-size');
const { internalCalculateObjectSize: internalCalculateObjectSizeFast } = require('../../parser/calculate-size-fast');
const { ByteArena, BsonBufferLease } = require('../memory/ByteArena');
const { BsonBudget } = require('../security/BsonBudget');
const { BsonMetrics } = require('../observability/BsonMetrics');
const { BsonHealth } = require('../observability/BsonHealth');
const { ShapePlanCache } = require('../codec/ShapePlanCache');
const { EncoderBuilder } = require('../fluent/EncoderBuilder');
const { DecoderBuilder } = require('../fluent/DecoderBuilder');
const { BsonDocumentView } = require('../document/BsonDocumentView');
const { resolveBsonProfile, mergeBsonConfiguration } = require('../compatibility/CompatibilityProfile');
const { BSONConfigurationError, BSONEncodingError } = require('../errors');

function mergeOptions(defaults, supplied) {
  return { ...(defaults || {}), ...(supplied || {}) };
}

function isStackOverflow(error) {
  return error instanceof RangeError && /maximum call stack|call stack size/i.test(error.message || '');
}

function isBufferCapacityError(error) {
  return error instanceof RangeError && /offset|bounds|outside|out of range|typed array length/i.test(error.message || '');
}

function asFiniteMaximum(value) {
  return Number.isFinite(value) ? value : Number.POSITIVE_INFINITY;
}

class BsonRuntime {
  constructor(options = {}) {
    const profileInput = options.profile ?? 'compat';
    const overrides = { ...options };
    for (const key of [
      'profile', 'dependencies', 'arena', 'metrics', 'shapeCache',
      'workerPool', 'toBSONAllowlist',
    ]) delete overrides[key];

    this.profile = resolveBsonProfile(profileInput, overrides);
    this.dependencies = options.dependencies || {};
    const configuredAllowlist = options.toBSONAllowlist
      ?? this.dependencies.toBSONAllowlist
      ?? this.profile.security.toBSONAllowlist
      ?? [];
    this.toBSONAllowlist = configuredAllowlist instanceof Set
      ? new Set(configuredAllowlist)
      : new Set(Array.isArray(configuredAllowlist) ? configuredAllowlist : [configuredAllowlist].filter(Boolean));
    this.arena = options.arena || new ByteArena({
      minBytes: this.profile.memory.initialBytes,
      maxLeaseBytes: this.profile.memory.maxLeaseBytes,
      maxRetainedBytes: this.profile.memory.maxRetainedBytes,
      maxBuffersPerBin: this.profile.memory.maxBuffersPerBin,
      zeroOnRelease: this.profile.memory.zeroOnRelease,
    });
    this.metrics = options.metrics || new BsonMetrics(this.profile.observability);
    this.shapeCache = options.shapeCache || new ShapePlanCache({
      maxEntries: this.profile.cache.shapeEntries,
      maxBytes: this.profile.cache.shapeBytes,
    });
    this.health = new BsonHealth(this);
    this.minimumBytes = this.profile.memory.initialBytes;
    this.primaryBuffer = null;
    this.activePrimarySerializations = 0;
    this.closed = false;
    this.frozen = false;
    this.workerPool = options.workerPool || null;
  }

  assertOpen() {
    if (this.closed) throw new BSONConfigurationError('BSON runtime is closed', { code: 'BSON_RUNTIME_CLOSED' });
  }

  freeze() { this.frozen = true; return this; }

  setInternalBufferSize(bytes) {
    this.assertOpen();
    if (!Number.isSafeInteger(bytes) || bytes < 1) throw new TypeError('Internal buffer size must be a positive safe integer');
    this.minimumBytes = Math.max(this.minimumBytes, bytes);
    this.arena.setMinimumBytes(Math.min(this.minimumBytes, this.profile.memory.maxLeaseBytes));
  }

  #budget(options = {}) {
    const limits = options.limits
      ? mergeBsonConfiguration(this.profile.limits, options.limits)
      : this.profile.limits;
    return new BsonBudget(limits, this.profile.name);
  }

  #security(options = {}) {
    const security = options.security
      ? mergeBsonConfiguration(this.profile.security, options.security)
      : { ...this.profile.security };

    for (const key of [
      'accessorPolicy', 'toBSONPolicy', 'duplicateKeyPolicy',
      'objectPrototype', 'canonicalArrays',
    ]) {
      if (options[key] !== undefined) security[key] = options[key];
    }

    return security;
  }

  #fastRuntime() {
    return {
      profile: this.profile.name,
      maxDepth: asFiniteMaximum(this.profile.limits.maxDepth),
    };
  }

  #canUseFastSerializer(settings, security) {
    if (settings.iterative === true || settings.hardened === true) return false;
    if (security.accessorPolicy !== 'invoke' || security.toBSONPolicy !== 'invoke') return false;
    if (this.profile.limits.enabled === true && this.profile.name !== 'rawmongo') return false;
    return true;
  }

  #canUseFastDeserializer(settings, security) {
    if (settings.iterative === true || settings.hardened === true) return false;
    if (security.duplicateKeyPolicy !== 'last-wins') return false;
    if (security.objectPrototype !== 'default' || security.canonicalArrays === true) return false;
    if (this.profile.limits.enabled === true && this.profile.name !== 'rawmongo') return false;
    return true;
  }

  #isPlainCompatRequest(options, mode) {
    if (this.profile.name !== 'compat') return false;
    if (options.iterative === true || options.hardened === true) return false;
    if (options.limits != null || options.security != null) return false;
    if (mode === 'serialize') {
      return options.accessorPolicy == null &&
        options.toBSONPolicy == null &&
        options.toBSONAllowlist == null &&
        options.shapeCache !== true;
    }
    return options.duplicateKeyPolicy == null &&
      options.objectPrototype == null &&
      options.canonicalArrays == null;
  }

  #serializePlainCompat(document, options) {
    const requested = Math.max(
      this.profile.memory.legacyMinimumBytes,
      this.minimumBytes,
      Number.isSafeInteger(options.minInternalBufferSize) ? options.minInternalBufferSize : 0,
    );
    const buffer = this.#ensurePrimaryBuffer(requested);
    let index;
    this.activePrimarySerializations++;
    try {
      index = serializeIntoFast(
        buffer,
        document,
        options.checkKeys === true,
        0,
        0,
        options.serializeFunctions === true,
        options.ignoreUndefined !== false,
        null,
        null,
      );
      if (index > buffer.byteLength) throw new RangeError('BSON fast serializer exceeded target buffer bounds');
    } catch (error) {
      if (!isStackOverflow(error) && !isBufferCapacityError(error)) throw error;
      return null;
    } finally {
      this.activePrimarySerializations--;
    }

    const output = ByteUtils.allocateUnsafe(index);
    output.set(buffer.subarray(0, index), 0);
    if (this.metrics.enabled) this.#recordEncode(index, { copy: true });
    return output;
  }

  #requestedBytes(settings, useFast, estimated = 0, options = {}) {
    const reserveLegacyScratch = useFast && options.fullFastScratch !== false;
    return Math.max(
      this.profile.memory.initialBytes,
      reserveLegacyScratch ? this.profile.memory.legacyMinimumBytes : 0,
      this.minimumBytes,
      Number.isSafeInteger(settings.minInternalBufferSize) ? settings.minInternalBufferSize : 0,
      estimated > 0 ? Math.ceil(estimated * 1.125) : 0,
    );
  }

  #ensurePrimaryBuffer(requestedBytes) {
    if (requestedBytes > this.profile.memory.maxLeaseBytes) {
      throw new BSONConfigurationError(
        `Requested BSON primary buffer ${requestedBytes} exceeds ${this.profile.memory.maxLeaseBytes}`,
        { code: 'BSON_PRIMARY_BUFFER_TOO_LARGE', actual: requestedBytes, expected: this.profile.memory.maxLeaseBytes },
      );
    }
    if (!this.primaryBuffer || this.primaryBuffer.byteLength < requestedBytes) {
      this.primaryBuffer = ByteUtils.allocateUnsafe(requestedBytes);
    }
    return this.primaryBuffer;
  }

  #syncArenaMetrics(before) {
    if (!this.metrics.enabled || !before) return;
    const after = this.arena.snapshot();
    this.metrics.increment('arenaAllocations', Math.max(0, after.allocations - before.allocations));
    this.metrics.increment('arenaReuses', Math.max(0, after.reuses - before.reuses));
    this.metrics.increment('arenaGrows', Math.max(0, after.grows - before.grows));
  }

  #recordEncode(byteLength, options = {}) {
    this.metrics.increment('encodeDocuments');
    this.metrics.increment('encodeBytes', byteLength);
    if (options.zeroCopy) this.metrics.increment('zeroCopyBytes', byteLength);
    if (options.copy) {
      this.metrics.increment('ownedCopies');
      this.metrics.increment('copiedBytes', byteLength);
    }
    if (options.direct) this.metrics.increment('directWrites');
  }

  #runIterativeIntoLease(lease, document, settings, security, budget, useShapeCache) {
    return serializeDocument(
      lease.current.buffer,
      document,
      settings.checkKeys === true,
      0,
      0,
      settings.serializeFunctions === true,
      settings.ignoreUndefined !== false,
      null,
      {
        profile: this.profile.name,
        budget,
        accessorPolicy: security.accessorPolicy,
        toBSONPolicy: security.toBSONPolicy,
        toBSONAllowlist: settings.toBSONAllowlist ?? this.toBSONAllowlist,
        shapeCache: useShapeCache ? this.shapeCache : null,
        grow: (required, _buffer, used) => {
          lease.current = this.arena.grow(lease.current, required, used);
          return lease.current.buffer;
        },
      },
    );
  }

  serializeLeased(document, options = {}) {
    this.assertOpen();
    const settings = mergeOptions(this.profile.serialize, options);
    const budget = this.#budget(options);
    const security = this.#security(options);
    const useFast = this.#canUseFastSerializer(settings, security);
    const useShapeCache = settings.shapeCache === true;
    const lookup = useShapeCache ? this.shapeCache.lookup(document) : { key: null, plan: null };
    if (lookup.plan) this.metrics.increment('shapeCacheHits');
    else if (lookup.key) this.metrics.increment('shapeCacheMisses');

    const estimated = lookup.plan?.maxBytes || lookup.plan?.estimatedBytes || 0;
    const requested = this.#requestedBytes(settings, useFast, estimated, { fullFastScratch: false });
    const beforeArena = this.metrics.enabled ? this.arena.snapshot() : null;
    const holder = { current: this.arena.acquire(requested) };
    const started = this.metrics.begin();

    try {
      let index;
      if (useFast) {
        let fastCompleted = false;
        while (!fastCompleted) {
          try {
            index = serializeIntoFast(
              holder.current.buffer,
              document,
              settings.checkKeys === true,
              0,
              0,
              settings.serializeFunctions === true,
              settings.ignoreUndefined !== false,
              null,
              this.#fastRuntime(),
            );
            if (index > holder.current.byteLength) {
              holder.current = this.arena.grow(
                holder.current,
                Math.max(index, holder.current.byteLength * 2),
                0,
              );
              continue;
            }
            budget.documentBytes(index, 0);
            fastCompleted = true;
          } catch (error) {
            if (isBufferCapacityError(error)) {
              holder.current = this.arena.grow(holder.current, holder.current.byteLength * 2, 0);
              continue;
            }
            if (!isStackOverflow(error)) throw error;
            this.metrics.increment('fastFallbacks');
            const result = this.#runIterativeIntoLease(holder, document, settings, security, budget, useShapeCache);
            index = result.index;
            fastCompleted = true;
          }
        }
      } else {
        const result = this.#runIterativeIntoLease(holder, document, settings, security, budget, useShapeCache);
        index = result.index;
      }

      this.#recordEncode(index, { zeroCopy: true });
      if (useShapeCache) this.shapeCache.record(lookup.key, index);
      return new BsonBufferLease(holder.current, index, () => this.#syncArenaMetrics(beforeArena));
    } catch (error) {
      holder.current.release();
      this.#syncArenaMetrics(beforeArena);
      this.metrics.increment('errors');
      if (error?.code?.includes('LIMIT') || error?.code?.includes('MAX_')) this.metrics.increment('limitRejections');
      throw error;
    } finally {
      this.metrics.observe('encode', started);
    }
  }

  serialize(document, options = {}) {
    this.assertOpen();

    if (this.activePrimarySerializations === 0 && this.#isPlainCompatRequest(options, 'serialize')) {
      const output = this.#serializePlainCompat(document, options);
      if (output) return output;
      this.metrics.increment('fastFallbacks');
      return this.serialize(document, { ...options, iterative: true });
    }

    const settings = mergeOptions(this.profile.serialize, options);
    const security = this.#security(options);
    const useFast = this.#canUseFastSerializer(settings, security);

    // The primary scratch buffer is private to this runtime and guarded against
    // reentrancy. Nested serialize() calls use independent arena leases.
    if (!useFast || this.activePrimarySerializations > 0) {
      const leased = this.serializeLeased(document, options);
      try {
        const output = leased.toOwnedBuffer();
        this.metrics.increment('ownedCopies');
        this.metrics.increment('copiedBytes', output.byteLength);
        return output;
      } finally {
        leased.release();
      }
    }

    const useShapeCache = settings.shapeCache === true;
    const lookup = useShapeCache ? this.shapeCache.lookup(document) : { key: null, plan: null };
    if (lookup.plan) this.metrics.increment('shapeCacheHits');
    else if (lookup.key) this.metrics.increment('shapeCacheMisses');
    const estimated = lookup.plan?.maxBytes || lookup.plan?.estimatedBytes || 0;
    const buffer = this.#ensurePrimaryBuffer(this.#requestedBytes(settings, true, estimated));
    const budget = this.#budget(options);
    const started = this.metrics.begin();
    let index;
    let fallback = false;

    this.activePrimarySerializations++;
    try {
      try {
        index = serializeIntoFast(
          buffer,
          document,
          settings.checkKeys === true,
          0,
          0,
          settings.serializeFunctions === true,
          settings.ignoreUndefined !== false,
          null,
          this.#fastRuntime(),
        );
        if (index > buffer.byteLength) {
          throw new RangeError('BSON fast serializer exceeded target buffer bounds');
        }
        budget.documentBytes(index, 0);
      } catch (error) {
        if (!isStackOverflow(error) && !isBufferCapacityError(error)) throw error;
        fallback = true;
      }
    } catch (error) {
      this.metrics.increment('errors');
      if (error?.code?.includes('LIMIT') || error?.code?.includes('MAX_')) this.metrics.increment('limitRejections');
      throw error;
    } finally {
      this.activePrimarySerializations--;
      this.metrics.observe('encode', started);
    }

    if (fallback) {
      this.metrics.increment('fastFallbacks');
      return this.serialize(document, { ...options, iterative: true });
    }

    const output = ByteUtils.allocateUnsafe(index);
    output.set(buffer.subarray(0, index), 0);
    this.#recordEncode(index, { copy: true });
    if (useShapeCache) this.shapeCache.record(lookup.key, index);
    return output;
  }

  encode(document, options = {}) { return this.serialize(document, options); }
  encodeLeased(document, options = {}) { return this.serializeLeased(document, options); }

  serializeIntoBuffer(document, target, options = {}) {
    this.assertOpen();
    const buffer = ByteUtils.toLocalBufferType(target);

    if (this.#isPlainCompatRequest(options, 'serialize')) {
      const start = Number.isSafeInteger(options.index) ? options.index : 0;
      if (start < 0 || start > buffer.byteLength) {
        throw new BSONEncodingError('Serialization index is outside the target buffer', {
          code: 'BSON_INVALID_TARGET_OFFSET', offset: start,
          expected: buffer.byteLength, actual: start,
        });
      }
      try {
        const nextIndex = serializeIntoFast(
          buffer,
          document,
          options.checkKeys === true,
          start,
          0,
          options.serializeFunctions === true,
          options.ignoreUndefined !== false,
          null,
          null,
        );
        if (nextIndex > buffer.byteLength) {
          throw new BSONEncodingError('Target buffer is too small for serialized BSON', {
            code: 'BSON_TARGET_BUFFER_TOO_SMALL', offset: start,
            expected: nextIndex, actual: buffer.byteLength,
          });
        }
        const bytesWritten = nextIndex - start;
        if (this.metrics.enabled) this.#recordEncode(bytesWritten, { zeroCopy: true, direct: true });
        return Object.freeze({
          buffer: target,
          bytesWritten,
          nextIndex,
          lastIndex: nextIndex - 1,
        });
      } catch (error) {
        if (!isStackOverflow(error)) throw error;
        this.metrics.increment('fastFallbacks');
        return this.serializeIntoBuffer(document, target, { ...options, iterative: true });
      }
    }

    const settings = mergeOptions(this.profile.serialize, options);
    const security = this.#security(options);
    const start = Number.isSafeInteger(settings.index) ? settings.index : 0;
    const started = this.metrics.begin();
    try {
      const result = serializeDocument(
        buffer, document, settings.checkKeys === true, start, 0,
        settings.serializeFunctions === true, settings.ignoreUndefined !== false, null,
        {
          profile: this.profile.name,
          budget: this.#budget(options),
          accessorPolicy: security.accessorPolicy,
          toBSONPolicy: security.toBSONPolicy,
          toBSONAllowlist: options.toBSONAllowlist ?? this.toBSONAllowlist,
          shapeCache: settings.shapeCache === true ? this.shapeCache : null,
        },
      );
      const bytesWritten = result.index - start;
      this.#recordEncode(bytesWritten, { zeroCopy: true, direct: true });
      return Object.freeze({
        buffer: target,
        bytesWritten,
        nextIndex: result.index,
        lastIndex: result.index - 1,
      });
    } catch (error) {
      this.metrics.increment('errors');
      throw error;
    } finally {
      this.metrics.observe('encode', started);
    }
  }

  serializeWithBufferAndIndex(document, target, options = {}) {
    return this.serializeIntoBuffer(document, target, options).lastIndex;
  }

  encodeInto(document, target, options = {}) {
    return this.serializeIntoBuffer(document, target, options);
  }

  calculateObjectSize(document, options = {}) {
    this.assertOpen();

    if (this.#isPlainCompatRequest(options, 'serialize')) {
      try {
        return internalCalculateObjectSizeFast(
          document,
          options.serializeFunctions === true,
          options.ignoreUndefined !== false,
          null,
        );
      } catch (error) {
        if (!isStackOverflow(error)) throw error;
        this.metrics.increment('fastFallbacks');
        return this.calculateObjectSize(document, { ...options, iterative: true });
      }
    }

    const settings = mergeOptions(this.profile.serialize, options);
    const security = this.#security(options);
    const useFast = this.#canUseFastSerializer(settings, security);
    const budget = this.#budget(options);

    if (useFast) {
      try {
        const byteLength = internalCalculateObjectSizeFast(
          document,
          settings.serializeFunctions === true,
          settings.ignoreUndefined !== false,
          this.#fastRuntime(),
        );
        budget.documentBytes(byteLength, 0);
        return byteLength;
      } catch (error) {
        if (!isStackOverflow(error)) throw error;
        this.metrics.increment('fastFallbacks');
      }
    }

    return internalCalculateObjectSize(
      document,
      settings.serializeFunctions === true,
      settings.ignoreUndefined !== false,
      {
        profile: this.profile.name,
        budget,
        accessorPolicy: security.accessorPolicy,
        toBSONPolicy: security.toBSONPolicy,
        toBSONAllowlist: options.toBSONAllowlist ?? this.toBSONAllowlist,
      },
    );
  }

  sizeOf(document, options = {}) { return this.calculateObjectSize(document, options); }

  deserialize(input, options = {}) {
    this.assertOpen();
    const buffer = ByteUtils.toLocalBufferType(input);

    if (this.#isPlainCompatRequest(options, 'deserialize')) {
      try {
        return internalDeserializeFast(buffer, options);
      } catch (error) {
        if (!isStackOverflow(error)) throw error;
        this.metrics.increment('fastFallbacks');
        return this.deserialize(buffer, { ...options, iterative: true });
      }
    }

    const settings = mergeOptions(this.profile.deserialize, options);
    const security = this.#security(options);
    const budget = this.#budget(options);
    const started = this.metrics.begin();

    try {
      const index = Number.isSafeInteger(settings.index) ? settings.index : 0;
      if (index < 0 || index + 4 > buffer.byteLength) {
        throw new BSONEncodingError('BSON input does not contain a complete document length', {
          code: 'BSON_INVALID_INPUT_OFFSET', offset: index,
        });
      }
      const size = NumberUtils.getInt32LE(buffer, index);
      budget.documentBytes(size, index);

      let value;
      if (this.#canUseFastDeserializer(settings, security)) {
        try {
          value = internalDeserializeFast(buffer, {
            ...settings,
            __runtime: this.#fastRuntime(),
          });
        } catch (error) {
          if (!isStackOverflow(error)) throw error;
          this.metrics.increment('fastFallbacks');
          value = internalDeserialize(buffer, {
            ...settings,
            limits: options.limits ? mergeBsonConfiguration(this.profile.limits, options.limits) : this.profile.limits,
            __security: security,
            __runtime: { profile: this.profile.name, budget },
          });
        }
      } else {
        value = internalDeserialize(buffer, {
          ...settings,
          limits: options.limits ? mergeBsonConfiguration(this.profile.limits, options.limits) : this.profile.limits,
          __security: security,
          __runtime: { profile: this.profile.name, budget },
        });
      }

      this.metrics.increment('decodeDocuments');
      this.metrics.increment('decodeBytes', size);
      return value;
    } catch (error) {
      this.metrics.increment('errors');
      if (/UTF-8/i.test(error?.message || '')) this.metrics.increment('utf8Failures');
      if (error?.code?.includes('LIMIT') || error?.code?.includes('MAX_')) this.metrics.increment('limitRejections');
      throw error;
    } finally {
      this.metrics.observe('decode', started);
    }
  }

  decode(input, options = {}) { return this.deserialize(input, options); }

  deserializeStream(data, startIndex, numberOfDocuments, documents, docStartIndex, options = {}) {
    this.assertOpen();
    const buffer = ByteUtils.toLocalBufferType(data);
    let index = startIndex;
    for (let offset = 0; offset < numberOfDocuments; offset++) {
      if (index + 4 > buffer.byteLength) throw new RangeError('BSON stream ended before the next document size');
      const size = NumberUtils.getInt32LE(buffer, index);
      documents[docStartIndex + offset] = this.deserialize(buffer, {
        ...options,
        allowObjectSmallerThanBufferSize: true,
        index,
      });
      index += size;
    }
    return index;
  }

  encoder(options = {}) { return new EncoderBuilder(this, options); }
  decoder(options = {}) { return new DecoderBuilder(this, options); }
  view(input, options = {}) { this.assertOpen(); return new BsonDocumentView(this, input, options); }

  inspect(input, options = {}) {
    const view = this.view(input, options);
    try {
      return Object.freeze({
        byteLength: view.byteLength,
        fields: Object.freeze(Array.from(view, ([name, element]) => ({
          name,
          type: element.type,
          valueOffset: element.valueOffset,
          valueLength: element.valueLength,
        }))),
      });
    } finally {
      view.release();
    }
  }

  withProfile(profile, overrides = {}) {
    return new BsonRuntime({
      profile,
      ...overrides,
      dependencies: this.dependencies,
      toBSONAllowlist: overrides.toBSONAllowlist ?? this.toBSONAllowlist,
    });
  }

  async serializeAsync(document, options = {}) {
    const enabled = this.profile.workers.enabled || options.forceWorker === true;
    const estimatedBytes = Number(options.estimatedBytes)
      || (options.shapeCache === true ? this.shapeCache.lookup(document).plan?.estimatedBytes : 0)
      || 0;
    const belowThreshold = estimatedBytes > 0 && estimatedBytes < this.profile.workers.thresholdBytes;
    if (!enabled || (belowThreshold && options.forceWorker !== true)) {
      await new Promise((resolve) => setImmediate(resolve));
      return this.serialize(document, options);
    }
    const pool = this.#getWorkerPool();
    this.metrics.increment('workerOffloads');
    return pool.serialize(document, options);
  }

  async deserializeAsync(input, options = {}) {
    const byteLength = input?.byteLength ?? 0;
    const enabled = this.profile.workers.enabled || options.forceWorker === true;
    if (!enabled || (byteLength < this.profile.workers.thresholdBytes && options.forceWorker !== true)) {
      await new Promise((resolve) => setImmediate(resolve));
      return this.deserialize(input, options);
    }
    const pool = this.#getWorkerPool();
    this.metrics.increment('workerOffloads');
    return pool.deserialize(input, options);
  }

  #getWorkerPool() {
    if (!this.workerPool) {
      const { CodecWorkerPool } = require('../workers/CodecWorkerPool');
      this.workerPool = new CodecWorkerPool(this, this.profile.workers);
    }
    return this.workerPool;
  }

  diagnostics() {
    return Object.freeze({
      profile: this.profile,
      arena: this.arena.snapshot(),
      primaryBufferBytes: this.primaryBuffer?.byteLength || 0,
      activePrimarySerializations: this.activePrimarySerializations,
      metrics: this.metrics.snapshot(),
      shapeCache: this.shapeCache.snapshot(),
      health: this.health.check(),
      workers: this.workerPool?.snapshot?.() || null,
      closed: this.closed,
      frozen: this.frozen,
    });
  }

  async close() {
    if (this.closed) return;
    this.closed = true;
    await this.workerPool?.close?.();
    this.workerPool = null;
    this.primaryBuffer = null;
    this.shapeCache.clear();
    this.arena.close();
  }
}

function createBSON(options = {}) { return new BsonRuntime(options); }

module.exports = { BsonRuntime, createBSON };
