'use strict';

import path from 'node:path';

import ReceiptSnapshot from '../contracts/ReceiptSnapshot.js';
import {
  PaymentReceiptNotFoundError,
  PaymentStudioConfigurationError,
} from '../errors/PaymentStudioError.js';
import {
  atomicWrite,
  ensureInside,
  fileExists,
  normalizeRelative,
  readJsonFile,
  walk,
} from '../support/index.js';

export class ReceiptRepository {
  constructor(options = {}) {
    this.root = path.resolve(options.root || process.cwd());
    this.driver = options.driver
      || (options.collection || options.db
        ? 'rawmongo'
        : options.directory
          ? 'filesystem'
          : 'memory');
    this.collectionName = options.collectionName || 'payment_receipts';
    this.collection = options.collection || null;
    this.db = options.db || null;
    this.requireTenant = options.requireTenant === true;
    this.directory = ensureInside(
      this.root,
      path.resolve(this.root, options.directory || 'storage/framework/payment/receipts'),
      'receipt directory',
    );
    this.memory = new Map();
    this.locks = new Map();
  }

  async init() {
    if (this.driver === 'rawmongo' && !this.collection) {
      this.collection = this.db?.collection?.(this.collectionName) || null;
    }
    return this;
  }

  async put(snapshot, options = {}) {
    const value = ReceiptSnapshot.create(snapshot);
    this.assertTenant(value.tenantId);
    await this.init();
    const lockKey = value.transactionId
      ? `${value.tenantId || 'global'}:${value.transactionId}`
      : value.id;
    return await this.withLock(lockKey, async () => {
      if (this.driver === 'rawmongo') return await this.putRawMongo(value, options);
      if (this.driver === 'filesystem') return await this.putFilesystem(value, options);
      return this.putMemory(value, options);
    });
  }

  async putRawMongo(value, options = {}) {
    if (!this.collection) {
      throw new PaymentStudioConfigurationError('RawMongo receipt collection is unavailable.', {
        code: 'PAYMENT_RECEIPT_STORE_UNAVAILABLE',
      });
    }

    const document = value.toJSON();
    const identity = value.transactionId
      ? { tenantId: value.tenantId, transactionId: value.transactionId }
      : { tenantId: value.tenantId, id: value.id };
    const existing = await this.collection.findOne?.(identity);
    if (existing && options.replace !== true) return ReceiptSnapshot.create(existing);

    if (existing && options.replace === true) {
      await this.collection.replaceOne?.(
        { tenantId: existing.tenantId, id: existing.id },
        document,
        { upsert: true },
      );
      return value;
    }

    if (typeof this.collection.findOneAndUpdate === 'function') {
      try {
        const result = await this.collection.findOneAndUpdate(
          identity,
          { $setOnInsert: document },
          { upsert: true, returnDocument: 'after' },
        );
        return ReceiptSnapshot.create(result?.value || result || document);
      } catch (error) {
        if (!isDuplicateKey(error)) throw error;
        const raced = await this.collection.findOne?.(identity);
        if (raced) return ReceiptSnapshot.create(raced);
        throw error;
      }
    }

    try {
      await this.collection.insertOne?.(document);
      return value;
    } catch (error) {
      if (!isDuplicateKey(error)) throw error;
      const raced = await this.collection.findOne?.(identity);
      if (raced) return ReceiptSnapshot.create(raced);
      throw error;
    }
  }

  async putFilesystem(value, options = {}) {
    const existing = value.transactionId
      ? await this.get(value.transactionId, { tenantId: value.tenantId })
      : await this.get(value.id, { tenantId: value.tenantId });
    if (existing && options.replace !== true) return existing;
    const file = this.fileFor(existing?.id || value.id);
    await atomicWrite(file, `${JSON.stringify(value.toJSON(), null, 2)}\n`, {
      mode: 0o600,
      overwrite: true,
    });
    return value;
  }

  putMemory(value, options = {}) {
    const existing = this.findMemory(value.transactionId || value.id, value.tenantId);
    if (existing && options.replace !== true) return existing;
    if (existing && existing.id !== value.id) this.memory.delete(existing.id);
    this.memory.set(value.id, value);
    return value;
  }

  async get(id, options = {}) {
    await this.init();
    const key = String(id);
    const tenantId = normalizeTenant(options.tenantId);
    this.assertTenant(tenantId);
    let value = null;

    if (this.driver === 'rawmongo') {
      value = await this.collection?.findOne?.({
        ...(tenantId == null ? {} : { tenantId }),
        $or: [{ id: key }, { number: key }, { transactionId: key }],
      });
    } else if (this.driver === 'filesystem') {
      const direct = this.fileFor(key);
      if (await fileExists(direct)) {
        const candidate = ReceiptSnapshot.create(await readJsonFile(direct));
        value = tenantMatches(candidate, tenantId) ? candidate : null;
      }
      if (!value) value = await this.findFilesystem(key, tenantId);
    } else {
      value = this.findMemory(key, tenantId);
    }

    return value ? ReceiptSnapshot.create(value) : null;
  }

  async require(id, options = {}) {
    const value = await this.get(id, options);
    if (!value) throw new PaymentReceiptNotFoundError(id);
    return value;
  }

  async list(options = {}) {
    await this.init();
    const limit = Math.max(1, Math.min(10_000, Number(options.limit) || 100));
    const tenantId = normalizeTenant(options.tenantId);
    this.assertTenant(tenantId);
    const filter = {
      ...(options.filter || {}),
      ...(tenantId == null ? {} : { tenantId }),
      ...(options.status ? { status: String(options.status) } : {}),
    };

    if (this.driver === 'rawmongo') {
      const cursor = this.collection?.find?.(filter);
      const rows = cursor?.sort?.({ createdAt: -1 })?.limit?.(limit) || cursor;
      const values = rows?.toArray
        ? await rows.toArray()
        : Array.isArray(rows)
          ? rows
          : [];
      return values.map((value) => ReceiptSnapshot.create(value));
    }

    if (this.driver === 'filesystem') {
      const files = await walk(this.directory, { extensions: ['.json'] });
      const values = [];
      for (const file of files) {
        const receipt = ReceiptSnapshot.create(await readJsonFile(file));
        if (!matchesFilter(receipt, filter)) continue;
        values.push(receipt);
      }
      return values
        .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
        .slice(0, limit);
    }

    return Array.from(this.memory.values())
      .filter((receipt) => matchesFilter(receipt, filter))
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
      .slice(0, limit);
  }

  assertTenant(tenantId) {
    if (this.requireTenant && tenantId == null) {
      throw new PaymentStudioConfigurationError(
        'A tenant ID is required for payment receipt storage and lookup.',
        { code: 'PAYMENT_RECEIPT_TENANT_REQUIRED' },
      );
    }
  }

  fileFor(id) {
    const safe = normalizeRelative(`${String(id).replace(/[^A-Za-z0-9._-]/g, '_')}.json`);
    return ensureInside(this.directory, path.join(this.directory, safe), 'receipt file');
  }

  findMemory(key, tenantId = null) {
    const normalized = String(key);
    const direct = this.memory.get(normalized);
    if (direct && (tenantId == null || direct.tenantId === tenantId)) return direct;
    return Array.from(this.memory.values()).find((entry) => (
      (tenantId == null || entry.tenantId === tenantId)
      && (entry.number === normalized || entry.transactionId === normalized)
    )) || null;
  }

  async findFilesystem(key, tenantId = null) {
    const values = await this.list({ limit: 10_000, tenantId });
    return values.find((entry) => entry.number === key || entry.transactionId === key) || null;
  }

  async withLock(key, callback) {
    const normalized = String(key || 'receipt');
    while (this.locks.has(normalized)) await this.locks.get(normalized);
    let release;
    const promise = new Promise((resolve) => { release = resolve; });
    this.locks.set(normalized, promise);
    try {
      return await callback();
    } finally {
      this.locks.delete(normalized);
      release();
    }
  }

  snapshot() {
    return {
      driver: this.driver,
      collection: this.collectionName,
      directory: this.driver === 'filesystem'
        ? path.relative(this.root, this.directory)
        : null,
      memorySize: this.memory.size,
      locks: this.locks.size,
      requireTenant: this.requireTenant,
    };
  }
}

function normalizeTenant(value) {
  if (value == null || value === '') return null;
  return String(value);
}

function tenantMatches(receipt, tenantId) {
  return tenantId == null || receipt?.tenantId === tenantId;
}

function matchesFilter(receipt, filter = {}) {
  const value = receipt?.toJSON?.() || receipt || {};
  for (const [key, expected] of Object.entries(filter || {})) {
    if (key === '$or') {
      if (!Array.isArray(expected) || !expected.some((candidate) => matchesFilter(value, candidate))) {
        return false;
      }
      continue;
    }
    if (expected && typeof expected === 'object' && !Array.isArray(expected)) {
      if ('$in' in expected && !expected.$in.includes(value[key])) return false;
      else if ('$eq' in expected && value[key] !== expected.$eq) return false;
      else if (!('$in' in expected) && !('$eq' in expected) && !matchesFilter(value[key], expected)) return false;
      continue;
    }
    if (value[key] !== expected) return false;
  }
  return true;
}

function isDuplicateKey(error) {
  return error?.code === 11000
    || error?.mongoCode === 11000
    || /duplicate key/i.test(error?.message || '');
}

export default ReceiptRepository;
