'use strict';

import crypto from 'node:crypto';
import { mkdir, open, readFile, rename, rm, chmod } from 'node:fs/promises';
import path from 'node:path';
import { ConfigError } from '../errors/ConfigError.js';

const BLOCKED_KEYS = new Set(['__proto__', 'prototype', 'constructor']);

export function stableStringify(value) {
  const ancestors = new Set();
  const encode = (entry) => {
    if (entry === null) return 'null';
    const type = typeof entry;
    if (type === 'string') return JSON.stringify(entry);
    if (type === 'number') return Number.isFinite(entry) ? String(entry) : 'null';
    if (type === 'boolean') return entry ? 'true' : 'false';
    if (type === 'bigint') return JSON.stringify(String(entry));
    if (type === 'undefined' || type === 'function' || type === 'symbol') return 'null';
    if (ancestors.has(entry)) throw new TypeError('Circular configuration snapshots cannot be persisted');
    ancestors.add(entry);
    let output;
    if (Array.isArray(entry)) output = `[${entry.map(encode).join(',')}]`;
    else {
      const keys = Object.keys(entry).filter((key) => !BLOCKED_KEYS.has(key)).sort();
      output = `{${keys.map((key) => `${JSON.stringify(key)}:${encode(entry[key])}`).join(',')}}`;
    }
    ancestors.delete(entry);
    return output;
  };
  return encode(value);
}

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function hmac(key, value) {
  return crypto.createHmac('sha256', key).update(value).digest('hex');
}

function safeEqual(left, right) {
  const a = Buffer.from(String(left || ''), 'utf8');
  const b = Buffer.from(String(right || ''), 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export async function atomicWrite(file, data, mode = 0o600, options = {}) {
  const directory = path.dirname(file);
  await mkdir(directory, { recursive: true });
  const temporary = `${file}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  let handle;
  try {
    handle = await open(temporary, 'wx', mode);
    await handle.writeFile(data);
    if (options.fsync !== false) await handle.sync();
    await handle.close();
    handle = null;
    await rename(temporary, file);
    await chmod(file, mode).catch(() => {});
    if (options.fsync !== false) {
      const directoryHandle = await open(directory, 'r').catch(() => null);
      if (directoryHandle) {
        await directoryHandle.sync().catch(() => {});
        await directoryHandle.close().catch(() => {});
      }
    }
  } catch (error) {
    await handle?.close().catch(() => {});
    await rm(temporary, { force: true }).catch(() => {});
    throw error;
  }
}

export class LastKnownGoodStore {
  constructor(options = {}) {
    this.path = path.resolve(options.path || 'storage/framework/config/last-known-good.json');
    this.hmacKey = options.hmacKey
      || process.env.RAWNODE_CONFIG_LKG_HMAC_KEY
      || process.env.RAWNODE_CONFIG_SNAPSHOT_HMAC_KEY
      || '';
    this.requireSignature = options.requireSignature === true || options.requireHmac === true;
    this.mode = options.mode == null ? 0o600 : Number(options.mode);
    this.fsync = options.fsync !== false;
    this.schemaVersion = 1;
  }

  createArtifact(snapshot, metadata = {}) {
    if (this.requireSignature && !this.hmacKey) {
      throw new ConfigError('Last-known-good signing key is required by policy', {
        code: 'CONFIG_LKG_SIGNING_KEY_MISSING',
        stage: 'recovery',
        source: this.path,
      });
    }
    const snapshotText = stableStringify(snapshot);
    const envelope = {
      schemaVersion: this.schemaVersion,
      createdAt: new Date().toISOString(),
      environment: metadata.environment || process.env.APP_ENV || process.env.NODE_ENV || 'development',
      application: metadata.application || process.env.RAWNODE_APP_NAME || process.env.APP_NAME || null,
      source: metadata.source || 'config',
      version: metadata.version ?? null,
      hashAlgorithm: 'sha256',
      hash: sha256(snapshotText),
      snapshot,
    };
    const canonical = stableStringify(envelope);
    return {
      ...envelope,
      signature: this.hmacKey ? `hmac-sha256=${hmac(this.hmacKey, canonical)}` : null,
    };
  }

  verify(artifact, options = {}) {
    const envelope = artifact && typeof artifact === 'object' ? artifact : null;
    if (!envelope || envelope.schemaVersion !== this.schemaVersion || !envelope.snapshot || typeof envelope.snapshot !== 'object') {
      return { ok: false, code: 'CONFIG_LKG_FORMAT_INVALID' };
    }

    let actualHash;
    try { actualHash = sha256(stableStringify(envelope.snapshot)); }
    catch (error) { return { ok: false, code: 'CONFIG_LKG_SNAPSHOT_INVALID', message: error.message }; }
    if (!safeEqual(actualHash, envelope.hash)) return { ok: false, code: 'CONFIG_LKG_HASH_MISMATCH' };

    const signature = String(envelope.signature || '');
    const unsigned = { ...envelope };
    delete unsigned.signature;
    const key = options.hmacKey || this.hmacKey;
    if (signature) {
      if (!key) return { ok: false, code: 'CONFIG_LKG_KEY_MISSING' };
      const expected = `hmac-sha256=${hmac(key, stableStringify(unsigned))}`;
      if (!safeEqual(signature, expected)) return { ok: false, code: 'CONFIG_LKG_SIGNATURE_INVALID' };
    } else if (options.requireHmac === true || options.requireSignature === true || this.requireSignature) {
      return { ok: false, code: 'CONFIG_LKG_UNSIGNED' };
    }

    return {
      ok: true,
      snapshot: envelope.snapshot,
      metadata: {
        createdAt: envelope.createdAt,
        environment: envelope.environment,
        application: envelope.application,
        source: envelope.source,
        version: envelope.version,
        hash: envelope.hash,
        signed: !!signature,
      },
      createdAt: envelope.createdAt,
      hash: envelope.hash,
    };
  }

  async save(snapshot, metadata = {}) {
    const artifact = this.createArtifact(snapshot, metadata);
    await atomicWrite(this.path, `${JSON.stringify(artifact, null, 2)}\n`, this.mode, { fsync: this.fsync });
    return {
      path: this.path,
      hash: artifact.hash,
      signed: !!artifact.signature,
      createdAt: artifact.createdAt,
    };
  }

  async load(options = {}) {
    let artifact;
    try { artifact = JSON.parse(await readFile(this.path, 'utf8')); }
    catch (error) {
      if (error?.code === 'ENOENT') return null;
      throw new ConfigError('Last-known-good config artifact could not be read', {
        code: 'CONFIG_LKG_READ_FAILED', stage: 'recovery', source: this.path, cause: error,
      });
    }
    const result = this.verify(artifact, options);
    if (!result.ok) {
      throw new ConfigError('Last-known-good config artifact verification failed', {
        code: result.code, stage: 'recovery', source: this.path,
      });
    }
    return { snapshot: result.snapshot, metadata: result.metadata };
  }
}

export default LastKnownGoodStore;
