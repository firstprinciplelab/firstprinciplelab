# RawNode FS Exact Change Protocol

## 3.0.1 portability erratum

Any 3.0.0 instruction that creates both case-only driver filenames is superseded. Install only `HttpReadonlyDriver.js` and export both class names from it.

This document is generated from the final overlay and the newest authoritative uploads. Existing-file anchors are complete exact source files, which makes placement deterministic and avoids line-number or partial-anchor drift. New files use the required create-file form.

Framework target layout: `src/fs/src/fs` for the RNFS package runtime.

## Change 1: `src/fs/src/fs/RNFS.js`

**File**: `src/fs/src/fs/RNFS.js`

**Anchor**: Locate this exact line or block:

```js
'use strict';

import { EventEmitter } from 'node:events';
import { pipeline } from 'node:stream/promises';
import { PassThrough } from 'node:stream';
import { parseURI, uriResource } from './uri.js';
import { normalizeObjectKey } from './utils/path.js';
import { toReadable, HashingTransform, ByteLimitTransform } from './utils/stream.js';
import { createEncryptTransform, createDecryptTransform, resolveEncryptionKey } from './security/Encryption.js';
import { PolicyEngine } from './security/PolicyEngine.js';
import { Metrics } from './observability/Metrics.js';
import { AuditLogger } from './observability/AuditLogger.js';
import { MemoryMetadata } from './metadata/MemoryMetadata.js';
import { RawMongoMetadata } from './metadata/RawMongoMetadata.js';
import {
  LocalDriver,
  S3Driver,
  S3CompatibleDriver,
  DigitalOceanSpacesDriver,
  CloudflareR2Driver,
  WasabiDriver,
  BackblazeB2Driver,
  LinodeObjectStorageDriver,
  VultrObjectStorageDriver,
  ScalewayObjectStorageDriver,
  MinioDriver,
  CephObjectStorageDriver,
  GCSDriver,
  AzureBlobDriver,
  WebDAVDriver,
  MemoryDriver,
  HttpReadOnlyDriver,
} from './drivers/index.js';
import { RNFSError, normalizeError, notImplemented, badRequest } from './errors.js';

function nowIso() { return new Date().toISOString(); }
function asArray(v) { return v == null ? [] : (Array.isArray(v) ? v : [v]); }
function safeCall(fn, ...args) {
  try { return fn?.(...args); } catch {}
}

const DRIVER_FACTORIES = {
  local: (cfg) => new LocalDriver(cfg),
  file: (cfg) => new LocalDriver(cfg),

  s3: (cfg) => new S3Driver(cfg),
  aws: (cfg) => new S3Driver(cfg),

  's3-compatible': (cfg) => new S3CompatibleDriver(cfg),
  s3compatible: (cfg) => new S3CompatibleDriver(cfg),
  s3compat: (cfg) => new S3CompatibleDriver(cfg),
  object: (cfg) => new S3CompatibleDriver(cfg),
  objectstorage: (cfg) => new S3CompatibleDriver(cfg),

  spaces: (cfg) => new DigitalOceanSpacesDriver(cfg),
  digitalocean: (cfg) => new DigitalOceanSpacesDriver(cfg),
  'digital-ocean': (cfg) => new DigitalOceanSpacesDriver(cfg),
  'digitalocean-spaces': (cfg) => new DigitalOceanSpacesDriver(cfg),
  'digital-ocean-spaces': (cfg) => new DigitalOceanSpacesDriver(cfg),
  do: (cfg) => new DigitalOceanSpacesDriver(cfg),

  r2: (cfg) => new CloudflareR2Driver(cfg),
  cloudflare: (cfg) => new CloudflareR2Driver(cfg),
  'cloudflare-r2': (cfg) => new CloudflareR2Driver(cfg),

  wasabi: (cfg) => new WasabiDriver(cfg),
  b2: (cfg) => new BackblazeB2Driver(cfg),
  backblaze: (cfg) => new BackblazeB2Driver(cfg),
  'backblaze-b2': (cfg) => new BackblazeB2Driver(cfg),
  linode: (cfg) => new LinodeObjectStorageDriver(cfg),
  'linode-objects': (cfg) => new LinodeObjectStorageDriver(cfg),
  'linode-object-storage': (cfg) => new LinodeObjectStorageDriver(cfg),
  vultr: (cfg) => new VultrObjectStorageDriver(cfg),
  'vultr-objects': (cfg) => new VultrObjectStorageDriver(cfg),
  scaleway: (cfg) => new ScalewayObjectStorageDriver(cfg),
  'scaleway-objects': (cfg) => new ScalewayObjectStorageDriver(cfg),
  minio: (cfg) => new MinioDriver(cfg),
  ceph: (cfg) => new CephObjectStorageDriver(cfg),
  radosgw: (cfg) => new CephObjectStorageDriver(cfg),
  garage: (cfg) => new S3CompatibleDriver({ ...cfg, provider: 'garage' }),
  seaweedfs: (cfg) => new S3CompatibleDriver({ ...cfg, provider: 'seaweedfs' }),
  oracle: (cfg) => new S3CompatibleDriver({ ...cfg, provider: 'oracle' }),
  oci: (cfg) => new S3CompatibleDriver({ ...cfg, provider: 'oracle' }),
  'google-s3': (cfg) => new S3CompatibleDriver({ ...cfg, provider: 'google-s3' }),
  'gcs-s3': (cfg) => new S3CompatibleDriver({ ...cfg, provider: 'google-s3' }),

  gcs: (cfg) => new GCSDriver(cfg),
  google: (cfg) => new GCSDriver(cfg),
  gcp: (cfg) => new GCSDriver(cfg),
  'google-cloud-storage': (cfg) => new GCSDriver(cfg),
  firebase: (cfg) => new GCSDriver(cfg),

  azure: (cfg) => new AzureBlobDriver(cfg),
  abs: (cfg) => new AzureBlobDriver(cfg),
  blob: (cfg) => new AzureBlobDriver(cfg),
  'azure-blob': (cfg) => new AzureBlobDriver(cfg),

  webdav: (cfg) => new WebDAVDriver(cfg),
  dav: (cfg) => new WebDAVDriver(cfg),

  memory: (cfg) => new MemoryDriver(cfg),
  mem: (cfg) => new MemoryDriver(cfg),
  testing: (cfg) => new MemoryDriver(cfg),

  http: (cfg) => new HttpReadOnlyDriver(cfg),
  https: (cfg) => new HttpReadOnlyDriver(cfg),
  cdn: (cfg) => new HttpReadOnlyDriver(cfg),
};

export class RNFS extends EventEmitter {
  constructor(config = {}) {
    super();
    this.config = config || {};
    this.app = config.app || null;
    this.logger = config.logger || this._safeResolve('logger') || console;
    this.metrics = config.metrics instanceof Metrics ? config.metrics : new Metrics(config.metrics || {});
    this.audit = config.audit instanceof AuditLogger ? config.audit : new AuditLogger({ ...(config.audit || {}), dir: config.auditDir || config.audit?.dir, enabled: config.audit?.enabled ?? config.auditEnabled, logger: this.logger });
    this.policy = config.policy instanceof PolicyEngine ? config.policy : new PolicyEngine(config.policies || config.policy || {});
    this.metadata = this._createMetadata(config.metadata || {});
    this.keyResolver = config.keyResolver || config.encryption?.keyResolver || null;
    this.defaultEncrypt = config.encryption?.enabled === true;
    this.maxBytes = Number(config.maxBytes || config.limits?.maxBytes || 0);
    this.mounts = new Map();
    this._ready = false;

    for (const [name, mountCfg] of Object.entries(config.mounts || {})) {
      this.mount(name, mountCfg);
    }
  }

  mount(name, mountCfg) {
    if (!name) throw badRequest('Mount name is required');
    const cfg = { ...(mountCfg || {}), name };
    const driverName = String(cfg.driver || cfg.type || 'local').toLowerCase();
    const factory = cfg.factory || this.config.driverFactories?.[driverName] || DRIVER_FACTORIES[driverName];
    if (!factory) throw new RNFSError(`Unknown RNFS driver '${driverName}'`, { code: 'RNFS_DRIVER_UNKNOWN', status: 500 });
    const driver = cfg.instance || factory(cfg, this);
    this.mounts.set(name, { name, scheme: cfg.scheme || driverName, driverName, driver, config: cfg });
    return this;
  }

  async init() {
    if (this._ready) return this;
    await this.audit.init();
    if (typeof this.metadata.ensureIndexes === 'function') await this.metadata.ensureIndexes();
    for (const m of this.mounts.values()) await m.driver.boot?.();
    this._ready = true;
    await this._emit('fs:ready', { mounts: [...this.mounts.keys()] });
    return this;
  }

  async close() {
    await this.audit.flush?.();
    for (const m of this.mounts.values()) await m.driver.close?.();
    await this.metadata.close?.();
    this._ready = false;
  }

  async read(uri, opts = {}, ctx = {}) {
    return this._op('read', uri, opts, async ({ parsed, mount, metadata }) => {
      await this._authorize('read', parsed, opts, metadata);
      if (metadata?.encryption && opts.range) throw badRequest('Range reads are not supported for client-side encrypted objects');
      const driverInput = this._driverInput(parsed, opts);
      let stream = await mount.driver.read(driverInput);
      if (metadata?.encryption && opts.decrypt !== false) {
        const keyInfo = await resolveEncryptionKey(this.keyResolver || opts.keyResolver, { ...metadata, purpose: 'decrypt' });
        if (!keyInfo?.key) throw badRequest('Encrypted object requires a keyResolver');
        stream = stream.pipe(createDecryptTransform({ key: keyInfo.key, iv: metadata.encryption.iv, tag: metadata.encryption.tag, aad: metadata.encryption.aad || uri }));
      }
      return stream;
    }, ctx);
  }

  async write(uri, input, opts = {}, ctx = {}) {
    return this._op('write', uri, opts, async ({ parsed, mount }) => {
      await this._authorize('write', parsed, opts, null);
      const readable = toReadable(input);
      const prepared = await this._prepareWriteStream(uri, readable, opts);
      const driverInput = this._driverInput(parsed, {
        ...opts,
        stream: prepared.stream,
        contentType: opts.contentType || opts.metadata?.contentType || 'application/octet-stream',
        metadata: opts.metadata || {},
      });
      let res;
      try {
        res = await mount.driver.write(driverInput);
      } finally {
        prepared.stream.destroy?.();
      }
      const writeMeta = await prepared.finalize();
      const statLike = res || {};
      const record = await this.metadata.upsert({
        uri,
        scheme: parsed.scheme,
        mount: parsed.mount,
        path: parsed.path,
        ownerId: opts.ownerId ?? opts.authContext?.userId ?? opts.metadata?.ownerId ?? null,
        contentType: opts.contentType || opts.metadata?.contentType || statLike.contentType || 'application/octet-stream',
        size: statLike.size ?? writeMeta.bytes ?? null,
        etag: statLike.etag || statLike.ETag || null,
        hashes: { sha256: writeMeta.sha256 },
        encryption: writeMeta.encryption || null,
        acl: opts.acl || opts.metadata?.acl || null,
        tags: asArray(opts.tags || opts.metadata?.tags),
        customMeta: opts.metadata || {},
        updatedAt: nowIso(),
      });
      await this.audit.append({ type: 'write', uri, mount: parsed.mount, size: record.size, actor: opts.authContext?.userId || 'unknown' });
      return { ...res, hashes: record.hashes, metadata: record };
    }, ctx);
  }

  async append(uri, input, opts = {}, ctx = {}) {
    return this._op('append', uri, opts, async ({ parsed, mount, metadata }) => {
      await this._authorize('write', parsed, opts, metadata);
      const driverInput = this._driverInput(parsed, { ...opts, stream: toReadable(input) });
      const res = await mount.driver.append(driverInput);
      const stat = await this.stat(uri, { ...opts, silentAudit: true }, ctx).catch(() => null);
      await this.metadata.upsert({ ...(metadata || { uri, scheme: parsed.scheme, mount: parsed.mount, path: parsed.path }), size: stat?.size ?? res?.size ?? null, updatedAt: nowIso() });
      await this.audit.append({ type: 'append', uri, actor: opts.authContext?.userId || 'unknown' });
      return res;
    }, ctx);
  }

  async copy(srcUri, dstUri, opts = {}, ctx = {}) {
    return this._op('copy', `${srcUri} -> ${dstUri}`, opts, async () => {
      const src = this._parse(srcUri);
      const dst = this._parse(dstUri);
      const srcMeta = await this.metadata.getByURI(srcUri);
      await this._authorize('read', src.parsed, opts, srcMeta);
      await this._authorize('write', dst.parsed, opts, null);

      if (src.mount === dst.mount && typeof src.mount.driver.copy === 'function') {
        const copyRes = await src.mount.driver.copy({ srcPath: src.parsed.path, dstPath: dst.parsed.path, srcKey: normalizeObjectKey(src.parsed.path), dstKey: normalizeObjectKey(dst.parsed.path), overwrite: opts.overwrite !== false, contentType: opts.contentType, signal: opts.signal });
        if (copyRes?.ok) {
          const stat = await this.stat(dstUri, { ...opts, silentAudit: true }, ctx).catch(() => null);
          await this.metadata.upsert({ ...(srcMeta || {}), uri: dstUri, scheme: dst.parsed.scheme, mount: dst.parsed.mount, path: dst.parsed.path, size: stat?.size ?? srcMeta?.size ?? null, updatedAt: nowIso() });
          await this.audit.append({ type: 'copy', src: srcUri, dst: dstUri, actor: opts.authContext?.userId || 'unknown' });
          return copyRes;
        }
      }

      const stream = await this.read(srcUri, opts, ctx);
      const res = await this.write(dstUri, stream, { ...opts, metadata: { ...(srcMeta?.customMeta || {}), ...(opts.metadata || {}) }, contentType: opts.contentType || srcMeta?.contentType }, ctx);
      await this.audit.append({ type: 'copy', src: srcUri, dst: dstUri, actor: opts.authContext?.userId || 'unknown' });
      return res;
    }, ctx);
  }

  async move(srcUri, dstUri, opts = {}, ctx = {}) {
    return this._op('move', `${srcUri} -> ${dstUri}`, opts, async () => {
      const src = this._parse(srcUri);
      const dst = this._parse(dstUri);
      const srcMeta = await this.metadata.getByURI(srcUri);
      await this._authorize('delete', src.parsed, opts, srcMeta);
      await this._authorize('write', dst.parsed, opts, null);

      if (src.mount === dst.mount && typeof src.mount.driver.move === 'function') {
        try {
          const res = await src.mount.driver.move({ srcPath: src.parsed.path, dstPath: dst.parsed.path, srcKey: normalizeObjectKey(src.parsed.path), dstKey: normalizeObjectKey(dst.parsed.path), overwrite: opts.overwrite !== false, signal: opts.signal });
          await this.metadata.removeByURI(srcUri);
          await this.metadata.upsert({ ...(srcMeta || {}), uri: dstUri, scheme: dst.parsed.scheme, mount: dst.parsed.mount, path: dst.parsed.path, updatedAt: nowIso() });
          await this.audit.append({ type: 'move', src: srcUri, dst: dstUri, actor: opts.authContext?.userId || 'unknown' });
          return res;
        } catch (err) {
          if (err?.code !== 'RNFS_NOT_IMPLEMENTED') throw err;
        }
      }

      await this.copy(srcUri, dstUri, opts, ctx);
      await this.remove(srcUri, opts, ctx);
      return { ok: 1 };
    }, ctx);
  }

  async remove(uri, opts = {}, ctx = {}) {
    return this._op('remove', uri, opts, async ({ parsed, mount, metadata }) => {
      await this._authorize('delete', parsed, opts, metadata);
      const res = await mount.driver.remove(this._driverInput(parsed, opts));
      await this.metadata.removeByURI(uri);
      await this.audit.append({ type: 'remove', uri, actor: opts.authContext?.userId || 'unknown' });
      return res;
    }, ctx);
  }

  async mkdir(uri, opts = {}, ctx = {}) {
    return this._op('mkdir', uri, opts, async ({ parsed, mount }) => {
      await this._authorize('write', parsed, opts, null);
      const res = await mount.driver.mkdir(this._driverInput(parsed, opts));
      await this.audit.append({ type: 'mkdir', uri, actor: opts.authContext?.userId || 'unknown' });
      return res;
    }, ctx);
  }

  async exists(uri, opts = {}, ctx = {}) {
    return this._op('exists', uri, opts, async ({ parsed, mount, metadata }) => {
      const allowed = await this._authorize('read', parsed, opts, metadata).then(() => true).catch((err) => {
        if (err?.status === 403) return false;
        throw err;
      });
      if (!allowed) return false;
      return mount.driver.exists(this._driverInput(parsed, opts));
    }, ctx);
  }

  async stat(uri, opts = {}, ctx = {}) {
    return this._op('stat', uri, opts, async ({ parsed, mount, metadata }) => {
      await this._authorize('read', parsed, opts, metadata);
      const stat = await mount.driver.stat(this._driverInput(parsed, opts));
      return { ...stat, metadata };
    }, ctx);
  }

  async list(uri, opts = {}, ctx = {}) {
    return this._op('list', uri, opts, async ({ parsed, mount, metadata }) => {
      await this._authorize('read', parsed, opts, metadata);
      const input = this._driverInput(parsed, opts);
      input.prefix = opts.prefix ?? normalizeObjectKey(parsed.path);
      return mount.driver.list(input);
    }, ctx);
  }

  async presign(uri, opts = {}, ctx = {}) {
    return this._op('presign', uri, opts, async ({ parsed, mount, metadata }) => {
      const method = String(opts.method || 'GET').toUpperCase();
      await this._authorize(method === 'PUT' || method === 'POST' ? 'write' : 'read', parsed, opts, metadata);
      return mount.driver.presign(this._driverInput(parsed, { ...opts, method }));
    }, ctx);
  }

  async setMetadata(uri, patch = {}, opts = {}, ctx = {}) {
    return this._op('setMetadata', uri, opts, async ({ parsed, metadata }) => {
      await this._authorize('write', parsed, opts, metadata);
      return this.metadata.upsert({ ...(metadata || {}), ...patch, uri, scheme: parsed.scheme, mount: parsed.mount, path: parsed.path, updatedAt: nowIso() });
    }, ctx);
  }

  async getMetadata(uri, opts = {}, ctx = {}) {
    return this._op('getMetadata', uri, opts, async ({ parsed, metadata }) => {
      await this._authorize('read', parsed, opts, metadata);
      return metadata;
    }, ctx);
  }

  async search(filter = {}, opts = {}, ctx = {}) {
    return this._op('search', JSON.stringify(filter), opts, async () => this.metadata.search(filter), ctx);
  }

  async setPermissions(uri, acl, opts = {}, ctx = {}) {
    return this.setMetadata(uri, { acl }, opts, ctx);
  }

  async getPermissions(uri, opts = {}, ctx = {}) {
    const meta = await this.getMetadata(uri, opts, ctx);
    return meta?.acl || null;
  }

  async checkAccess(uriOrResource, action, authContext = {}, attrs = {}) {
    const parsed = uriOrResource.includes('://') ? parseURI(uriOrResource) : null;
    const metadata = parsed ? await this.metadata.getByURI(uriOrResource) : null;
    return this.policy.check({ action, resource: parsed ? uriResource(parsed) : uriOrResource, authContext, attrs, metadata });
  }

  async createMultipart(uri, opts = {}, ctx = {}) {
    return this._op('createMultipart', uri, opts, async ({ parsed, mount }) => {
      await this._authorize('write', parsed, opts, null);
      if (typeof mount.driver.createMultipart !== 'function') throw notImplemented('Driver does not support multipart create');
      return mount.driver.createMultipart(this._driverInput(parsed, opts));
    }, ctx);
  }

  async uploadPart(uri, part = {}, opts = {}, ctx = {}) {
    return this._op('uploadPart', uri, opts, async ({ parsed, mount }) => {
      await this._authorize('write', parsed, opts, null);
      return mount.driver.uploadPart(this._driverInput(parsed, { ...opts, ...part, stream: toReadable(part.stream || opts.stream) }));
    }, ctx);
  }

  async completeMultipart(uri, data = {}, opts = {}, ctx = {}) {
    return this._op('completeMultipart', uri, opts, async ({ parsed, mount }) => {
      await this._authorize('write', parsed, opts, null);
      const res = await mount.driver.completeMultipart(this._driverInput(parsed, { ...opts, ...data }));
      await this.audit.append({ type: 'multipart:complete', uri, actor: opts.authContext?.userId || 'unknown' });
      return res;
    }, ctx);
  }

  async abortMultipart(uri, data = {}, opts = {}, ctx = {}) {
    return this._op('abortMultipart', uri, opts, async ({ parsed, mount }) => {
      await this._authorize('write', parsed, opts, null);
      return mount.driver.abortMultipart(this._driverInput(parsed, { ...opts, ...data }));
    }, ctx);
  }

  snapshotMetrics() { return this.metrics.snapshot(); }
  prometheusMetrics(opts = {}) { return this.metrics.prometheus(opts); }

  _createMetadata(metadataCfg) {
    if (metadataCfg && typeof metadataCfg.upsert === 'function') return metadataCfg;
    const driver = String(metadataCfg.driver || metadataCfg.type || 'memory').toLowerCase();
    if (driver === 'memory') return new MemoryMetadata(metadataCfg);
    if (driver === 'rawmongo' || driver === 'mongo') {
      const client = metadataCfg.client || this._safeResolve('rawmongo') || this._safeResolve('db') || this._safeResolve('database');
      return new RawMongoMetadata({ ...metadataCfg, client });
    }
    throw new RNFSError(`Unknown RNFS metadata driver '${driver}'`, { code: 'RNFS_METADATA_UNKNOWN' });
  }

  _parse(uri) {
    const parsed = parseURI(uri);
    const mount = this.mounts.get(parsed.mount);
    if (!mount) throw new RNFSError(`Unknown RNFS mount '${parsed.mount}'`, { code: 'RNFS_MOUNT_UNKNOWN', status: 404 });
    return { parsed, mount };
  }

  _driverInput(parsed, opts = {}) {
    const key = normalizeObjectKey(parsed.path);
    return {
      ...opts,
      path: parsed.path,
      key,
      mount: parsed.mount,
      scheme: parsed.scheme,
      signal: opts.signal,
    };
  }

  async _prepareWriteStream(uri, readable, opts = {}) {
    const maxBytes = Number(opts.maxBytes || this.maxBytes || 0);
    const limiter = maxBytes > 0 ? new ByteLimitTransform(maxBytes) : null;
    const hash = new HashingTransform('sha256');
    let current = readable;
    if (limiter) current = current.pipe(limiter);
    current = current.pipe(hash);

    const shouldEncrypt = opts.encrypt === true || (opts.encrypt !== false && this.defaultEncrypt);
    let encryption = null;
    if (shouldEncrypt) {
      const keyInfo = await resolveEncryptionKey(opts.keyResolver || this.keyResolver, { uri, purpose: 'encrypt' });
      if (!keyInfo?.key) throw badRequest('Encryption enabled but no keyResolver/key was provided');
      const aad = opts.encryption?.aad || uri;
      const enc = createEncryptTransform({ key: keyInfo.key, aad, iv: opts.encryption?.iv });
      current = current.pipe(enc.stream);
      encryption = { alg: 'AES-256-GCM', keyId: keyInfo.keyId || keyInfo.id || null, iv: enc.iv.toString('hex'), aad, _getTag: enc.getTag };
    }

    return {
      stream: current,
      async finalize() {
        const out = { bytes: hash.bytes, sha256: hash.digest() };
        if (encryption) {
          out.encryption = { ...encryption, tag: encryption._getTag().toString('hex') };
          delete out.encryption._getTag;
        }
        return out;
      },
    };
  }

  async _authorize(action, parsed, opts = {}, metadata = null) {
    const resource = uriResource(parsed);
    const attrs = { path: parsed.path, mount: parsed.mount, scheme: parsed.scheme, ...(opts.attrs || {}) };
    return this.policy.authorize({ action, resource, authContext: opts.authContext || {}, attrs, metadata });
  }

  async _op(name, subject, opts, fn, ctx = {}) {
    await this.init();
    const labels = { op: name };
    const startPayload = { op: name, subject };
    await this._emit('fs:operation:start', startPayload);
    this.metrics.inc('operations_total', 1, labels);
    try {
      const parsedState = typeof subject === 'string' && subject.includes('://') && !subject.includes(' -> ')
        ? (() => { const p = this._parse(subject); return { ...p, metadata: null }; })()
        : null;
      if (parsedState) parsedState.metadata = await this.metadata.getByURI(subject);
      const result = await this.metrics.time('operation_duration_ms', () => fn(parsedState || {}), labels);
      this.metrics.inc('operations_ok_total', 1, labels);
      await this._emit('fs:operation:success', { op: name, subject });
      return result;
    } catch (err) {
      const normalized = normalizeError(err, { code: `RNFS_${name.toUpperCase()}_FAILED` });
      this.metrics.inc('operations_error_total', 1, { op: name, code: normalized.code });
      await this._emit('fs:operation:error', { op: name, subject, error: { code: normalized.code, message: normalized.message } });
      throw normalized;
    }
  }

  async _emit(event, payload) {
    this.emit(event, payload);
    const bus = this._safeResolve('events');
    if (bus?.dispatch) await bus.dispatch(event, payload);
  }

  _safeResolve(key) {
    try { return this.app?.resolve?.(key); } catch { return null; }
  }
}

export function createRNFS(config = {}) {
  return new RNFS(config);
}
```

**Action**: Replace it with:

**Payload**:

```js
'use strict';

import { EventEmitter } from 'node:events';
import crypto from 'node:crypto';
import { Writable } from 'node:stream';
import { parseURI, uriResource } from './uri.js';
import { normalizeObjectKey } from './utils/path.js';
import { parseBytes } from './utils/bytes.js';
import {
  ByteLimitTransform,
  HashingTransform,
  OperationActivityTransform,
  destroyOnAbort,
  inputSize,
  pipeline,
  readStreamBuffer,
  toReadable,
} from './utils/stream.js';
import { createEncryptTransform, createDecryptTransform, resolveEncryptionKey } from './security/Encryption.js';
import { PolicyEngine } from './security/PolicyEngine.js';
import { Metrics } from './observability/Metrics.js';
import { AuditLogger } from './observability/AuditLogger.js';
import { MemoryMetadata } from './metadata/MemoryMetadata.js';
import { RawMongoMetadata } from './metadata/RawMongoMetadata.js';
import { ReconciliationRegistry } from './consistency/ReconciliationRegistry.js';
import { OperationExecutor } from './operation/OperationExecutor.js';
import { DeliveryState } from './operation/DeliveryState.js';
import {
  StorageCapability,
  assertDriverCapability,
  capabilitySnapshot,
  driverSupports,
} from './contracts/capabilities.js';
import {
  LocalDriver,
  S3Driver,
  S3CompatibleDriver,
  DigitalOceanSpacesDriver,
  CloudflareR2Driver,
  WasabiDriver,
  BackblazeB2Driver,
  LinodeObjectStorageDriver,
  VultrObjectStorageDriver,
  ScalewayObjectStorageDriver,
  MinioDriver,
  CephObjectStorageDriver,
  GCSDriver,
  AzureBlobDriver,
  WebDAVDriver,
  MemoryDriver,
  HttpReadOnlyDriver,
} from './drivers/index.js';
import {
  RNFSError,
  RNFSIntegrityError,
  RNFSPartialCommitError,
  badRequest,
  normalizeError,
  notImplemented,
  tooLarge,
} from './errors.js';

function nowIso() { return new Date().toISOString(); }
function asArray(value) { return value == null ? [] : (Array.isArray(value) ? value : [value]); }
function bounded(value, maximum = 1024) {
  const text = String(value ?? '');
  return text.length > maximum ? `${text.slice(0, maximum)}…` : text;
}
function mutation(name) {
  return !new Set(['read', 'exists', 'stat', 'list', 'presign', 'getMetadata', 'search', 'checkAccess', 'verify']).has(name);
}

export const DRIVER_ALIASES = Object.freeze({
  local: 'local', file: 'local',
  s3: 's3', aws: 's3',
  's3-compatible': 's3-compatible', s3compatible: 's3-compatible', s3compat: 's3-compatible', object: 's3-compatible', objectstorage: 's3-compatible',
  spaces: 'spaces', digitalocean: 'spaces', 'digital-ocean': 'spaces', 'digitalocean-spaces': 'spaces', 'digital-ocean-spaces': 'spaces', do: 'spaces',
  r2: 'r2', cloudflare: 'r2', 'cloudflare-r2': 'r2',
  wasabi: 'wasabi', b2: 'b2', backblaze: 'b2', 'backblaze-b2': 'b2',
  linode: 'linode', 'linode-objects': 'linode', 'linode-object-storage': 'linode',
  vultr: 'vultr', 'vultr-objects': 'vultr',
  scaleway: 'scaleway', 'scaleway-objects': 'scaleway',
  minio: 'minio', ceph: 'ceph', radosgw: 'ceph', garage: 'garage', seaweedfs: 'seaweedfs', oracle: 'oracle', oci: 'oracle',
  'google-s3': 'google-s3', 'gcs-s3': 'google-s3',
  gcs: 'gcs', google: 'gcs', gcp: 'gcs', 'google-cloud-storage': 'gcs', firebase: 'gcs',
  azure: 'azure', abs: 'azure', blob: 'azure', 'azure-blob': 'azure',
  webdav: 'webdav', dav: 'webdav',
  memory: 'memory', mem: 'memory', testing: 'memory',
  http: 'http', https: 'http', cdn: 'http',
});

export const DRIVER_FACTORIES = Object.freeze({
  local: (config) => new LocalDriver(config),
  file: (config) => new LocalDriver(config),
  s3: (config) => new S3Driver(config),
  aws: (config) => new S3Driver(config),
  's3-compatible': (config) => new S3CompatibleDriver(config),
  s3compatible: (config) => new S3CompatibleDriver(config),
  s3compat: (config) => new S3CompatibleDriver(config),
  object: (config) => new S3CompatibleDriver(config),
  objectstorage: (config) => new S3CompatibleDriver(config),
  spaces: (config) => new DigitalOceanSpacesDriver(config),
  digitalocean: (config) => new DigitalOceanSpacesDriver(config),
  'digital-ocean': (config) => new DigitalOceanSpacesDriver(config),
  'digitalocean-spaces': (config) => new DigitalOceanSpacesDriver(config),
  'digital-ocean-spaces': (config) => new DigitalOceanSpacesDriver(config),
  do: (config) => new DigitalOceanSpacesDriver(config),
  r2: (config) => new CloudflareR2Driver(config),
  cloudflare: (config) => new CloudflareR2Driver(config),
  'cloudflare-r2': (config) => new CloudflareR2Driver(config),
  wasabi: (config) => new WasabiDriver(config),
  b2: (config) => new BackblazeB2Driver(config),
  backblaze: (config) => new BackblazeB2Driver(config),
  'backblaze-b2': (config) => new BackblazeB2Driver(config),
  linode: (config) => new LinodeObjectStorageDriver(config),
  'linode-objects': (config) => new LinodeObjectStorageDriver(config),
  'linode-object-storage': (config) => new LinodeObjectStorageDriver(config),
  vultr: (config) => new VultrObjectStorageDriver(config),
  'vultr-objects': (config) => new VultrObjectStorageDriver(config),
  scaleway: (config) => new ScalewayObjectStorageDriver(config),
  'scaleway-objects': (config) => new ScalewayObjectStorageDriver(config),
  minio: (config) => new MinioDriver(config),
  ceph: (config) => new CephObjectStorageDriver(config),
  radosgw: (config) => new CephObjectStorageDriver(config),
  garage: (config) => new S3CompatibleDriver({ ...config, provider: 'garage' }),
  seaweedfs: (config) => new S3CompatibleDriver({ ...config, provider: 'seaweedfs' }),
  oracle: (config) => new S3CompatibleDriver({ ...config, provider: 'oracle' }),
  oci: (config) => new S3CompatibleDriver({ ...config, provider: 'oracle' }),
  'google-s3': (config) => new S3CompatibleDriver({ ...config, provider: 'google-s3' }),
  'gcs-s3': (config) => new S3CompatibleDriver({ ...config, provider: 'google-s3' }),
  gcs: (config) => new GCSDriver(config),
  google: (config) => new GCSDriver(config),
  gcp: (config) => new GCSDriver(config),
  'google-cloud-storage': (config) => new GCSDriver(config),
  firebase: (config) => new GCSDriver(config),
  azure: (config) => new AzureBlobDriver(config),
  abs: (config) => new AzureBlobDriver(config),
  blob: (config) => new AzureBlobDriver(config),
  'azure-blob': (config) => new AzureBlobDriver(config),
  webdav: (config) => new WebDAVDriver(config),
  dav: (config) => new WebDAVDriver(config),
  memory: (config) => new MemoryDriver(config),
  mem: (config) => new MemoryDriver(config),
  testing: (config) => new MemoryDriver(config),
  http: (config) => new HttpReadOnlyDriver(config),
  https: (config) => new HttpReadOnlyDriver(config),
  cdn: (config) => new HttpReadOnlyDriver(config),
});

const OPERATION_CAPABILITY = Object.freeze({
  read: StorageCapability.READ,
  write: StorageCapability.WRITE,
  append: StorageCapability.APPEND,
  remove: StorageCapability.REMOVE,
  mkdir: StorageCapability.MKDIR,
  exists: StorageCapability.EXISTS,
  stat: StorageCapability.STAT,
  list: StorageCapability.LIST,
  presign: StorageCapability.PRESIGN,
  createMultipart: StorageCapability.MULTIPART_CREATE,
  uploadPart: StorageCapability.MULTIPART_UPLOAD_PART,
  completeMultipart: StorageCapability.MULTIPART_COMPLETE,
  abortMultipart: StorageCapability.MULTIPART_ABORT,
});

export class RNFS extends EventEmitter {
  constructor(config = {}) {
    super();
    this.config = config || {};
    this.app = config.app || null;
    this.logger = config.logger || this._safeResolve('logger') || console;
    this.compatibility = String(config.compatibility?.profile || config.compatibility || config.profile || 'compat').toLowerCase();
    this.strictScheme = config.strictScheme === true || config.strictConfig === true || this.compatibility === 'strict' || this.compatibility === 'production';
    this.metrics = config.metrics instanceof Metrics ? config.metrics : new Metrics(config.metrics || {});
    this.audit = config.audit instanceof AuditLogger
      ? config.audit
      : new AuditLogger({
          ...(config.audit || {}),
          dir: config.auditDir || config.audit?.dir,
          enabled: config.audit?.enabled ?? config.auditEnabled,
          logger: this.logger,
        });
    this.policy = config.policy instanceof PolicyEngine ? config.policy : new PolicyEngine(config.policies || config.policy || {});
    this.metadata = this._createMetadata(config.metadata || {});
    this.reconciliation = config.reconciliation instanceof ReconciliationRegistry
      ? config.reconciliation
      : new ReconciliationRegistry(config.reconciliation || {});
    this.keyResolver = config.keyResolver || config.encryption?.keyResolver || null;
    this.defaultEncrypt = config.encryption?.enabled === true;
    this.maxBytes = parseBytes(config.maxBytes ?? config.limits?.maxBytes, 0);
    this.auditFailurePolicy = config.audit?.failurePolicy === 'error' ? 'error' : 'isolate';
    this.eventFailurePolicy = config.events?.failurePolicy === 'error' ? 'error' : 'isolate';
    const execution = config.execution || {};
    this.executor = config.executor instanceof OperationExecutor
      ? config.executor
      : new OperationExecutor({
          metrics: this.metrics,
          logger: this.logger,
          emit: (event, payload) => this._emit(event, payload),
          defaultTimeoutMs: execution.defaultTimeoutMs || config.limits?.operationTimeoutMs || 0,
          historyLimit: execution.historyLimit || config.metrics?.historyLimit || 256,
          observabilityStrict: this.eventFailurePolicy === 'error',
          admission: execution.admission || execution || config.admission || config.limits?.admission || {},
        });
    this.mounts = new Map();
    this.state = 'idle';
    this._ready = false;
    this._initPromise = null;
    this._closePromise = null;
    this._closed = false;

    for (const [name, mountConfig] of Object.entries(config.mounts || {})) this.mount(name, mountConfig);
  }

  mount(name, mountConfig = {}) {
    if (!name) throw badRequest('Mount name is required');
    if (this._ready && this.strictScheme) throw new RNFSError('Mount registration is frozen after RNFS initialization', { code: 'RNFS_MOUNTS_FROZEN', status: 409 });
    const config = { ...(mountConfig || {}), name };
    const driverName = String(config.driver || config.type || 'local').toLowerCase();
    const factory = config.factory || this.config.driverFactories?.[driverName] || DRIVER_FACTORIES[driverName];
    if (!factory) throw new RNFSError(`Unknown RNFS driver '${driverName}'`, { code: 'RNFS_DRIVER_UNKNOWN', status: 500 });
    const driver = config.instance || factory(config, this);
    if (!driver || typeof driver.read !== 'function') throw new RNFSError(`Invalid RNFS driver for mount '${name}'`, { code: 'RNFS_DRIVER_INVALID', status: 500 });
    this.mounts.set(String(name), {
      name: String(name),
      scheme: String(config.scheme || driverName).toLowerCase(),
      driverName,
      driver,
      config,
    });
    return this;
  }

  init() {
    if (this._ready) return Promise.resolve(this);
    if (this._initPromise) return this._initPromise;
    if (this._closed) return Promise.reject(new RNFSError('RNFS is closed', { code: 'RNFS_CLOSED', status: 503 }));
    this.state = 'initializing';
    this._initPromise = (async () => {
      const booted = [];
      try {
        await this.audit.init();
        await this.metadata.ensureIndexes?.();
        for (const mount of this.mounts.values()) {
          await mount.driver.boot?.();
          booted.push(mount.driver);
        }
        this._ready = true;
        this.state = 'ready';
        await this._emit('fs:ready', {
          schemaVersion: 1,
          mounts: [...this.mounts.keys()],
          state: this.state,
        });
        return this;
      } catch (error) {
        this.state = 'failed';
        for (const driver of booted.reverse()) {
          try { await driver.close?.(); } catch {}
        }
        throw normalizeError(error, { code: 'RNFS_INIT_FAILED' });
      }
    })().catch((error) => { this._initPromise = null; throw error; });
    return this._initPromise;
  }

  close(options = {}) {
    if (this._closePromise) return this._closePromise;
    if (this._closed) return Promise.resolve();
    this.state = 'closing';
    this._closePromise = (async () => {
      await this.executor.close({ abortActive: options.abortActive !== false });
      const failures = [];
      for (const mount of [...this.mounts.values()].reverse()) {
        try { await mount.driver.close?.(); } catch (error) { failures.push(error); }
      }
      for (const resource of [this.metadata, this.reconciliation, this.audit]) {
        try { await resource?.close?.(); } catch (error) { failures.push(error); }
      }
      this._ready = false;
      this._closed = true;
      this.state = failures.length ? 'closed-with-errors' : 'closed';
      if (failures.length && options.ignoreErrors !== true) {
        throw new AggregateError(failures, 'One or more RNFS resources failed to close');
      }
    })();
    return this._closePromise;
  }

  async read(uri, options = {}, context = {}) {
    const opts = this._callOptions(options, context);
    return this._op('read', uri, opts, context, { uri, streamResult: true }, async (state) => {
      await this._authorize('read', state.parsed, opts, state.metadata, state.context);
      if (state.metadata?.encryption && opts.range) throw badRequest('Range reads are not supported for whole-object client-side encrypted objects');
      let stream = await state.mount.driver.read(this._driverInput(state.parsed, opts, state));
      if (!stream || typeof stream.pipe !== 'function') throw new RNFSError('Filesystem driver read() did not return a readable stream', { code: 'RNFS_DRIVER_INVALID_READ' });
      destroyOnAbort(stream, state.signal);
      if (state.metadata?.encryption && opts.decrypt !== false) {
        const keyInfo = await resolveEncryptionKey(opts.keyResolver || this.keyResolver, {
          ...state.metadata,
          uri,
          tenantId: state.operation.tenantId,
          purpose: 'decrypt',
        });
        if (!keyInfo?.key) throw badRequest('Encrypted object requires a keyResolver');
        stream = stream.pipe(createDecryptTransform({
          key: keyInfo.key,
          iv: state.metadata.encryption.iv,
          tag: state.metadata.encryption.tag,
          aad: state.metadata.encryption.aad || uri,
        }));
        destroyOnAbort(stream, state.signal);
      }
      return stream;
    });
  }

  async write(uri, input, options = {}, context = {}) {
    const opts = this._callOptions(options, context);
    const reservedBytes = opts.contentLength ?? inputSize(input) ?? undefined;
    return this._op('write', uri, opts, context, { uri, bytes: reservedBytes }, async (state) => {
      await this._authorize('write', state.parsed, opts, null, state.context);
      const prepared = await this._prepareWriteStream(uri, toReadable(input), opts, state.operation);
      const contentType = opts.contentType || opts.metadata?.contentType || 'application/octet-stream';
      let result;
      try {
        result = await state.mount.driver.write(this._driverInput(state.parsed, {
          ...opts,
          stream: prepared.stream,
          contentLength: opts.contentLength ?? inputSize(input) ?? undefined,
          contentType,
          metadata: opts.metadata || {},
        }, state));
      } finally {
        prepared.dispose();
      }
      state.operation.markDelivery(DeliveryState.ACKNOWLEDGED);
      let writeMetadata;
      try {
        writeMetadata = await prepared.finalize();
      } catch (error) {
        throw await this._partialCommit(state, error, {
          uri,
          objectCommitted: true,
          metadataCommitted: false,
          reason: 'write-object-committed-finalization-failed',
        });
      }
      const statLike = result || {};
      let record;
      try {
        record = await this.metadata.upsert({
          uri,
          scheme: state.parsed.scheme,
          mount: state.parsed.mount,
          path: state.parsed.path,
          tenantId: state.operation.tenantId,
          ownerId: opts.ownerId ?? opts.authContext?.userId ?? opts.metadata?.ownerId ?? null,
          contentType: contentType || statLike.contentType,
          size: statLike.size ?? writeMetadata.bytes ?? null,
          etag: statLike.etag || statLike.ETag || null,
          providerVersion: statLike.versionId || statLike.generation || null,
          hashes: { sha256: writeMetadata.sha256 },
          encryption: writeMetadata.encryption || null,
          acl: opts.acl || opts.metadata?.acl || null,
          visibility: opts.visibility || state.mount.config.visibility || null,
          tags: asArray(opts.tags || opts.metadata?.tags),
          customMeta: opts.metadata || {},
          status: 'ready',
          updatedAt: nowIso(),
        }, { expectedRevision: opts.metadataRevision });
      } catch (error) {
        throw await this._partialCommit(state, error, {
          uri,
          objectCommitted: true,
          metadataCommitted: false,
          reason: 'write-object-committed-metadata-failed',
        });
      }
      await this._audit({ type: 'write', uri, mount: state.parsed.mount, size: record.size, actor: state.operation.principalId, operationId: state.operation.operationId }, state);
      await this._emit('fs:object:written', this._objectEvent(state, { uri, size: record.size, contentType: record.contentType }));
      return { ...result, hashes: record.hashes, metadata: record };
    });
  }

  async append(uri, input, options = {}, context = {}) {
    const opts = this._callOptions(options, context);
    return this._op('append', uri, opts, context, { uri, bytes: opts.contentLength ?? inputSize(input) ?? undefined }, async (state) => {
      await this._authorize('write', state.parsed, opts, state.metadata, state.context);
      if (state.metadata?.encryption) {
        throw new RNFSError('Appending to a whole-object encrypted object is unsafe; rewrite the object instead.', {
          code: 'RNFS_ENCRYPTED_APPEND_UNSUPPORTED',
          status: 409,
        });
      }
      let stream = toReadable(input);
      const limiter = this._byteLimiter(opts);
      const activity = new OperationActivityTransform(state.operation);
      if (limiter) stream = stream.pipe(limiter);
      stream = stream.pipe(activity);
      destroyOnAbort(stream, state.signal);
      const result = await state.mount.driver.append(this._driverInput(state.parsed, { ...opts, stream }, state));
      state.operation.markDelivery(DeliveryState.ACKNOWLEDGED);
      let stat = null;
      try { stat = await state.mount.driver.stat(this._driverInput(state.parsed, opts, state)); } catch {}
      try {
        await this.metadata.upsert({
          ...(state.metadata || { uri, scheme: state.parsed.scheme, mount: state.parsed.mount, path: state.parsed.path }),
          size: stat?.size ?? result?.size ?? null,
          hashes: null,
          integrity: { status: 'unknown', reason: 'append-requires-full-rehash' },
          updatedAt: nowIso(),
        }, { expectedRevision: opts.metadataRevision });
      } catch (error) {
        throw await this._partialCommit(state, error, { uri, objectCommitted: true, metadataCommitted: false, reason: 'append-object-committed-metadata-failed' });
      }
      await this._audit({ type: 'append', uri, actor: state.operation.principalId, operationId: state.operation.operationId }, state);
      return result;
    });
  }

  async copy(sourceUri, destinationUri, options = {}, context = {}) {
    const opts = this._callOptions(options, context);
    return this._op('copy', `${sourceUri} -> ${destinationUri}`, opts, context, {}, async (state) => {
      const source = this._parse(sourceUri);
      const destination = this._parse(destinationUri);
      state.operation.mount = source.parsed.mount;
      const sourceMetadata = await this.metadata.getByURI(sourceUri);
      assertDriverCapability(source.mount.driver, StorageCapability.READ, { mount: source.parsed.mount });
      assertDriverCapability(destination.mount.driver, StorageCapability.WRITE, { mount: destination.parsed.mount });
      await this._authorize('read', source.parsed, opts, sourceMetadata, state.context);
      await this._authorize('write', destination.parsed, opts, null, state.context);

      if (source.mount === destination.mount && driverSupports(source.mount.driver, StorageCapability.COPY)) {
        const result = await source.mount.driver.copy({
          srcPath: source.parsed.path,
          dstPath: destination.parsed.path,
          srcKey: normalizeObjectKey(source.parsed.path),
          dstKey: normalizeObjectKey(destination.parsed.path),
          overwrite: opts.overwrite !== false,
          contentType: opts.contentType,
          ifMatch: opts.ifMatch,
          ifNoneMatch: opts.ifNoneMatch,
          signal: state.signal,
          operation: state.operation,
          context: state.context,
        });
        state.operation.markDelivery(DeliveryState.ACKNOWLEDGED);
        try {
          const stat = await destination.mount.driver.stat(this._driverInput(destination.parsed, opts, state)).catch(() => null);
          await this.metadata.upsert({
            ...(sourceMetadata || {}),
            uri: destinationUri,
            scheme: destination.parsed.scheme,
            mount: destination.parsed.mount,
            path: destination.parsed.path,
            size: stat?.size ?? sourceMetadata?.size ?? null,
            status: 'ready',
            updatedAt: nowIso(),
          });
        } catch (error) {
          throw await this._partialCommit(state, error, {
            source: sourceUri,
            destination: destinationUri,
            objectCommitted: true,
            metadataCommitted: false,
            reason: 'native-copy-committed-metadata-failed',
          });
        }
        await this._audit({ type: 'copy', src: sourceUri, dst: destinationUri, actor: state.operation.principalId, operationId: state.operation.operationId }, state);
        return { ...result, copied: true, sourceDeleted: null, state: 'committed', atomic: false };
      }

      const stream = await this.read(sourceUri, opts, state.context);
      const result = await this.write(destinationUri, stream, {
        ...opts,
        metadata: { ...(sourceMetadata?.customMeta || {}), ...(opts.metadata || {}) },
        contentType: opts.contentType || sourceMetadata?.contentType,
      }, state.context);
      await this._audit({ type: 'copy', src: sourceUri, dst: destinationUri, actor: state.operation.principalId, operationId: state.operation.operationId }, state);
      return { ...result, copied: true, sourceDeleted: null, state: 'committed', atomic: false };
    });
  }

  async move(sourceUri, destinationUri, options = {}, context = {}) {
    const opts = this._callOptions(options, context);
    return this._op('move', `${sourceUri} -> ${destinationUri}`, opts, context, {}, async (state) => {
      const source = this._parse(sourceUri);
      const destination = this._parse(destinationUri);
      state.operation.mount = source.parsed.mount;
      const sourceMetadata = await this.metadata.getByURI(sourceUri);
      await this._authorize('delete', source.parsed, opts, sourceMetadata, state.context);
      await this._authorize('write', destination.parsed, opts, null, state.context);

      if (source.mount === destination.mount && driverSupports(source.mount.driver, StorageCapability.MOVE)) {
        const result = await source.mount.driver.move({
          srcPath: source.parsed.path,
          dstPath: destination.parsed.path,
          srcKey: normalizeObjectKey(source.parsed.path),
          dstKey: normalizeObjectKey(destination.parsed.path),
          overwrite: opts.overwrite !== false,
          signal: state.signal,
          operation: state.operation,
          context: state.context,
        });
        state.operation.markDelivery(DeliveryState.ACKNOWLEDGED);
        try {
          await this.metadata.removeByURI(sourceUri);
          await this.metadata.upsert({
            ...(sourceMetadata || {}),
            uri: destinationUri,
            scheme: destination.parsed.scheme,
            mount: destination.parsed.mount,
            path: destination.parsed.path,
            status: 'ready',
            updatedAt: nowIso(),
          });
        } catch (error) {
          throw await this._partialCommit(state, error, {
            source: sourceUri,
            destination: destinationUri,
            objectCommitted: true,
            metadataCommitted: false,
            sourceDeleted: true,
            reason: 'native-move-committed-metadata-failed',
          });
        }
        await this._audit({ type: 'move', src: sourceUri, dst: destinationUri, actor: state.operation.principalId, operationId: state.operation.operationId }, state);
        return { ...result, copied: true, sourceDeleted: true, state: 'committed', atomic: result?.atomic === true };
      }

      const copied = await this.copy(sourceUri, destinationUri, opts, state.context);
      try {
        await this.remove(sourceUri, opts, state.context);
      } catch (error) {
        throw await this._partialCommit(state, error, {
          source: sourceUri,
          destination: destinationUri,
          objectCommitted: true,
          metadataCommitted: true,
          sourceDeleted: false,
          reason: 'move-copy-succeeded-source-delete-failed',
          details: { copied },
        });
      }
      return { ...copied, copied: true, sourceDeleted: true, state: 'committed', atomic: false };
    });
  }

  async remove(uri, options = {}, context = {}) {
    const opts = this._callOptions(options, context);
    return this._op('remove', uri, opts, context, { uri }, async (state) => {
      await this._authorize('delete', state.parsed, opts, state.metadata, state.context);
      const result = await state.mount.driver.remove(this._driverInput(state.parsed, opts, state));
      state.operation.markDelivery(DeliveryState.ACKNOWLEDGED);
      try { await this.metadata.removeByURI(uri, { expectedRevision: opts.metadataRevision }); }
      catch (error) {
        throw await this._partialCommit(state, error, { uri, objectCommitted: true, metadataCommitted: false, reason: 'delete-object-committed-metadata-failed' });
      }
      await this._audit({ type: 'remove', uri, actor: state.operation.principalId, operationId: state.operation.operationId }, state);
      await this._emit('fs:object:removed', this._objectEvent(state, { uri }));
      return result;
    });
  }

  async mkdir(uri, options = {}, context = {}) {
    const opts = this._callOptions(options, context);
    return this._op('mkdir', uri, opts, context, { uri }, async (state) => {
      await this._authorize('write', state.parsed, opts, null, state.context);
      const result = await state.mount.driver.mkdir(this._driverInput(state.parsed, opts, state));
      state.operation.markDelivery(DeliveryState.ACKNOWLEDGED);
      await this._audit({ type: 'mkdir', uri, actor: state.operation.principalId, operationId: state.operation.operationId }, state);
      return result;
    });
  }

  async exists(uri, options = {}, context = {}) {
    const opts = this._callOptions(options, context);
    return this._op('exists', uri, opts, context, { uri }, async (state) => {
      const allowed = await this._authorize('read', state.parsed, opts, state.metadata, state.context).then(() => true).catch((error) => {
        if (error?.status === 403) return false;
        throw error;
      });
      return allowed ? state.mount.driver.exists(this._driverInput(state.parsed, opts, state)) : false;
    });
  }

  async stat(uri, options = {}, context = {}) {
    const opts = this._callOptions(options, context);
    return this._op('stat', uri, opts, context, { uri }, async (state) => {
      await this._authorize('read', state.parsed, opts, state.metadata, state.context);
      const stat = await state.mount.driver.stat(this._driverInput(state.parsed, opts, state));
      return { ...stat, metadata: state.metadata };
    });
  }

  async list(uri, options = {}, context = {}) {
    const opts = this._callOptions(options, context);
    return this._op('list', uri, opts, context, { uri }, async (state) => {
      await this._authorize('read', state.parsed, opts, state.metadata, state.context);
      const input = this._driverInput(state.parsed, opts, state);
      input.prefix = opts.prefix ?? normalizeObjectKey(state.parsed.path);
      return state.mount.driver.list(input);
    });
  }

  async presign(uri, options = {}, context = {}) {
    const opts = this._callOptions(options, context);
    return this._op('presign', uri, opts, context, { uri }, async (state) => {
      const method = String(opts.method || 'GET').toUpperCase();
      await this._authorize(method === 'PUT' || method === 'POST' ? 'write' : 'read', state.parsed, opts, state.metadata, state.context);
      const input = this._driverInput(state.parsed, { ...opts, method }, state);
      return typeof state.mount.driver.presignAsync === 'function'
        ? state.mount.driver.presignAsync(input)
        : state.mount.driver.presign(input);
    });
  }

  async setMetadata(uri, patch = {}, options = {}, context = {}) {
    const opts = this._callOptions(options, context);
    return this._op('setMetadata', uri, opts, context, { uri, capability: null }, async (state) => {
      await this._authorize('write', state.parsed, opts, state.metadata, state.context);
      return this.metadata.upsert({
        ...(state.metadata || {}),
        ...patch,
        uri,
        scheme: state.parsed.scheme,
        mount: state.parsed.mount,
        path: state.parsed.path,
        updatedAt: nowIso(),
      }, { expectedRevision: opts.metadataRevision ?? patch.expectedRevision });
    });
  }

  async getMetadata(uri, options = {}, context = {}) {
    const opts = this._callOptions(options, context);
    return this._op('getMetadata', uri, opts, context, { uri, capability: null }, async (state) => {
      await this._authorize('read', state.parsed, opts, state.metadata, state.context);
      return state.metadata;
    });
  }

  async search(filter = {}, options = {}, context = {}) {
    const opts = this._callOptions(options, context);
    return this._op('search', bounded(JSON.stringify(filter)), opts, context, { capability: null }, async (state) => {
      if (this.compatibility !== 'compat' || this.config.authorizeSearch === true) {
        await this.policy.authorize({
          action: 'metadata.read',
          resource: 'rnfs://metadata/search',
          authContext: opts.authContext || {},
          attrs: { filter },
          metadata: null,
        });
      }
      return opts.page === true && typeof this.metadata.searchPage === 'function'
        ? this.metadata.searchPage(filter, opts)
        : this.metadata.search(filter, opts);
    });
  }

  async setPermissions(uri, acl, options = {}, context = {}) { return this.setMetadata(uri, { acl }, options, context); }
  async getPermissions(uri, options = {}, context = {}) { return (await this.getMetadata(uri, options, context))?.acl || null; }

  async checkAccess(uriOrResource, action, authContext = {}, attrs = {}) {
    const parsed = String(uriOrResource).includes('://') ? parseURI(uriOrResource) : null;
    const metadata = parsed ? await this.metadata.getByURI(uriOrResource) : null;
    return this.policy.check({ action, resource: parsed ? uriResource(parsed) : uriOrResource, authContext, attrs, metadata });
  }

  async createMultipart(uri, options = {}, context = {}) {
    const opts = this._callOptions(options, context);
    return this._op('createMultipart', uri, opts, context, { uri }, async (state) => {
      await this._authorize('write', state.parsed, opts, null, state.context);
      return state.mount.driver.createMultipart(this._driverInput(state.parsed, opts, state));
    });
  }

  async uploadPart(uri, part = {}, options = {}, context = {}) {
    const opts = this._callOptions(options, context);
    return this._op('uploadPart', uri, opts, context, { uri, bytes: part.contentLength ?? opts.contentLength ?? inputSize(part.stream || opts.stream) ?? undefined }, async (state) => {
      await this._authorize('write', state.parsed, opts, null, state.context);
      let stream = toReadable(part.stream || opts.stream);
      stream = stream.pipe(new OperationActivityTransform(state.operation));
      destroyOnAbort(stream, state.signal);
      return state.mount.driver.uploadPart(this._driverInput(state.parsed, { ...opts, ...part, stream }, state));
    });
  }

  async completeMultipart(uri, data = {}, options = {}, context = {}) {
    const opts = this._callOptions(options, context);
    return this._op('completeMultipart', uri, opts, context, { uri }, async (state) => {
      await this._authorize('write', state.parsed, opts, null, state.context);
      const result = await state.mount.driver.completeMultipart(this._driverInput(state.parsed, { ...opts, ...data }, state));
      state.operation.markDelivery(DeliveryState.ACKNOWLEDGED);
      let stat = null;
      try { stat = await state.mount.driver.stat(this._driverInput(state.parsed, opts, state)); } catch {}
      try {
        await this.metadata.upsert({
          uri,
          scheme: state.parsed.scheme,
          mount: state.parsed.mount,
          path: state.parsed.path,
          tenantId: state.operation.tenantId,
          ownerId: opts.ownerId ?? opts.authContext?.userId ?? null,
          contentType: opts.contentType || stat?.contentType || 'application/octet-stream',
          size: stat?.size ?? opts.size ?? null,
          etag: result?.etag || stat?.etag || null,
          hashes: opts.hashes || null,
          status: 'ready',
          updatedAt: nowIso(),
        });
      } catch (error) {
        throw await this._partialCommit(state, error, { uri, objectCommitted: true, metadataCommitted: false, reason: 'multipart-completed-metadata-failed' });
      }
      await this._audit({ type: 'multipart:complete', uri, actor: state.operation.principalId, operationId: state.operation.operationId }, state);
      await this._emit('fs:multipart:completed', this._objectEvent(state, { uri, uploadId: data.uploadId || null }));
      return result;
    });
  }

  async abortMultipart(uri, data = {}, options = {}, context = {}) {
    const opts = this._callOptions(options, context);
    return this._op('abortMultipart', uri, opts, context, { uri }, async (state) => {
      await this._authorize('write', state.parsed, opts, null, state.context);
      const result = await state.mount.driver.abortMultipart(this._driverInput(state.parsed, { ...opts, ...data }, state));
      await this._emit('fs:multipart:aborted', this._objectEvent(state, { uri, uploadId: data.uploadId || null }));
      return result;
    });
  }

  async verify(uri, options = {}, context = {}) {
    const opts = this._callOptions(options, context);
    const metadata = await this.getMetadata(uri, opts, context);
    const expected = String(opts.expectedSha256 || metadata?.hashes?.sha256 || '').toLowerCase();
    if (!expected) throw badRequest('Integrity verification requires expectedSha256 or stored metadata hash');
    const hash = crypto.createHash('sha256');
    let bytes = 0;
    const stream = await this.read(uri, opts, context);
    const sink = new Writable({
      write(chunk, _encoding, callback) {
        try { bytes += chunk.length; hash.update(chunk); callback(); } catch (error) { callback(error); }
      },
    });
    if (opts.signal) await pipeline(stream, sink, { signal: opts.signal });
    else await pipeline(stream, sink);
    const actual = hash.digest('hex');
    const left = Buffer.from(actual, 'hex');
    const right = /^[a-f0-9]{64}$/i.test(expected) ? Buffer.from(expected, 'hex') : Buffer.alloc(0);
    const ok = left.length === right.length && crypto.timingSafeEqual(left, right);
    if (!ok) throw new RNFSIntegrityError('Filesystem object SHA-256 does not match the expected value', { details: { uri, expected, actual, bytes } });
    return { ok: true, uri, algorithm: 'sha256', expected, actual, bytes };
  }

  async getBuffer(uri, options = {}, context = {}) {
    const maxBytes = Number(options.maxBytes);
    if (!Number.isFinite(maxBytes) || maxBytes < 1) throw badRequest('getBuffer() requires an explicit positive maxBytes option');
    return readStreamBuffer(await this.read(uri, options, context), maxBytes, { signal: options.signal });
  }

  async getText(uri, options = {}, context = {}) {
    const buffer = await this.getBuffer(uri, options, context);
    return buffer.toString(options.encoding || 'utf8');
  }

  capabilities(name = null) {
    if (name != null) {
      const mount = this.mounts.get(String(name));
      if (!mount) throw new RNFSError(`Unknown RNFS mount '${name}'`, { code: 'RNFS_MOUNT_UNKNOWN', status: 404 });
      return capabilitySnapshot(mount.driver);
    }
    return Object.fromEntries([...this.mounts.entries()].map(([mountName, mount]) => [mountName, capabilitySnapshot(mount.driver)]));
  }

  snapshotMetrics() { return this.metrics.snapshot(); }
  prometheusMetrics(options = {}) { return this.metrics.prometheus(options); }
  executionSnapshot(options = {}) { return this.executor.snapshot(options); }
  reconciliationStatus(options = {}) { return this.reconciliation.list(options); }

  async health(options = {}) {
    const mounts = {};
    let ready = this._ready;
    let degraded = false;
    for (const [name, mount] of this.mounts) {
      try {
        const status = await mount.driver.healthCheck?.({ signal: options.signal }) || { ok: true };
        mounts[name] = { ...status, capabilities: capabilitySnapshot(mount.driver) };
        if (status.ok === false) { ready = false; degraded = true; }
      } catch (error) {
        mounts[name] = { ok: false, state: 'unavailable', error: error?.message || String(error), capabilities: capabilitySnapshot(mount.driver) };
        ready = false; degraded = true;
      }
    }
    const reconciliation = await this.reconciliation.health();
    if (reconciliation.pending > 0) degraded = true;
    return {
      ok: ready,
      live: !this._closed,
      ready,
      degraded,
      state: this.state,
      mounts,
      metadata: await this.metadata.health?.() || { ok: true },
      reconciliation,
      execution: this.executor.snapshot(),
      audit: this.audit.snapshot?.() || null,
    };
  }

  _createMetadata(metadataConfig) {
    if (metadataConfig && typeof metadataConfig.upsert === 'function') return metadataConfig;
    const driver = String(metadataConfig.driver || metadataConfig.type || 'memory').toLowerCase();
    if (driver === 'memory') return new MemoryMetadata(metadataConfig);
    if (driver === 'rawmongo' || driver === 'mongo') {
      const client = metadataConfig.client || this._safeResolve('rawmongo') || this._safeResolve('db') || this._safeResolve('database');
      return new RawMongoMetadata({ ...metadataConfig, client });
    }
    throw new RNFSError(`Unknown RNFS metadata driver '${driver}'`, { code: 'RNFS_METADATA_UNKNOWN' });
  }

  _parse(uri) {
    const parsed = parseURI(uri, this.config.paths || {});
    const mount = this.mounts.get(parsed.mount);
    if (!mount) throw new RNFSError(`Unknown RNFS mount '${parsed.mount}'`, { code: 'RNFS_MOUNT_UNKNOWN', status: 404 });
    if (this.strictScheme) {
      const allowed = new Set([mount.scheme, mount.driverName, ...(mount.config.schemes || [])].map((value) => String(value).toLowerCase()));
      if (!allowed.has(parsed.scheme)) {
        throw new RNFSError(`URI scheme '${parsed.scheme}' does not match mount '${parsed.mount}'`, {
          code: 'RNFS_SCHEME_MOUNT_MISMATCH',
          status: 400,
          details: { scheme: parsed.scheme, mount: parsed.mount, expected: [...allowed] },
        });
      }
    }
    return { parsed, mount };
  }

  _driverInput(parsed, options = {}, state = {}) {
    const operation = state.operation || null;
    return {
      ...options,
      path: parsed.path,
      key: normalizeObjectKey(parsed.path),
      mount: parsed.mount,
      scheme: parsed.scheme,
      signal: state.signal || operation?.signal || options.signal,
      deadline: state.deadline || operation?.deadline || null,
      timeoutMs: operation?.deadline && Number.isFinite(operation.deadline.remainingMs()) ? operation.deadline.remainingMs() : options.timeoutMs,
      operation,
      context: state.context || null,
    };
  }

  async _prepareWriteStream(uri, readable, options, operation) {
    const streams = [readable];
    let current = readable;
    const limiter = this._byteLimiter(options);
    if (limiter) { current = current.pipe(limiter); streams.push(limiter); }
    const hash = new HashingTransform('sha256');
    current = current.pipe(hash); streams.push(hash);
    const shouldEncrypt = options.encrypt === true || (options.encrypt !== false && this.defaultEncrypt);
    let encryption = null;
    if (shouldEncrypt) {
      const keyInfo = await resolveEncryptionKey(options.keyResolver || this.keyResolver, {
        uri,
        tenantId: operation?.tenantId || null,
        purpose: 'encrypt',
      });
      if (!keyInfo?.key) throw badRequest('Encryption enabled but no keyResolver/key was provided');
      const aad = options.encryption?.aad || uri;
      const encrypted = createEncryptTransform({ key: keyInfo.key, aad, iv: options.encryption?.iv });
      current = current.pipe(encrypted.stream); streams.push(encrypted.stream);
      encryption = {
        version: 1,
        alg: 'AES-256-GCM',
        algorithm: 'AES-256-GCM',
        keyId: keyInfo.keyId || keyInfo.id || null,
        iv: encrypted.iv.toString('hex'),
        aad,
        mode: 'whole-object',
        _getTag: encrypted.getTag,
      };
    }
    const activity = new OperationActivityTransform(operation);
    current = current.pipe(activity); streams.push(activity);
    const disposeAbort = destroyOnAbort(readable, operation?.signal);
    const onError = (error) => {
      for (const stream of streams) if (stream !== readable && !stream.destroyed) stream.destroy(error);
      if (!readable.destroyed) readable.destroy(error);
    };
    for (const stream of streams) stream.once('error', onError);
    return {
      stream: current,
      dispose() {
        disposeAbort();
        for (const stream of streams) stream.removeListener('error', onError);
      },
      async finalize() {
        const sha256 = hash.digest();
        if (!sha256) throw new RNFSError('Write stream did not complete; hash is unavailable', { code: 'RNFS_WRITE_STREAM_INCOMPLETE' });
        const result = { bytes: hash.bytes, sha256 };
        if (encryption) {
          result.encryption = { ...encryption, tag: encryption._getTag().toString('hex') };
          delete result.encryption._getTag;
        }
        return result;
      },
    };
  }

  _byteLimiter(options = {}) {
    const maximum = Number(options.maxBytes || this.maxBytes || 0);
    return maximum > 0 ? new ByteLimitTransform(maximum) : null;
  }

  async _authorize(action, parsed, options = {}, metadata = null, context = {}) {
    return this.policy.authorize({
      action,
      resource: uriResource(parsed),
      authContext: options.authContext || context.authContext || {},
      attrs: { path: parsed.path, mount: parsed.mount, scheme: parsed.scheme, tenantId: options.tenantId || context.tenantId || null, ...(options.attrs || {}) },
      metadata,
    });
  }

  async _op(name, subject, options, context, spec, run) {
    await this.init();
    return this.executor.execute({
      name,
      subject,
      options,
      context,
      mutation: mutation(name),
      streamResult: spec.streamResult === true,
      bytes: spec.bytes,
      run: async (execution) => {
        const state = { ...execution, options };
        if (spec.uri) {
          Object.assign(state, this._parse(spec.uri));
          state.operation.mount = state.parsed.mount;
          state.metadata = spec.loadMetadata === false ? null : await this.metadata.getByURI(spec.uri);
          const capability = spec.capability === null ? null : (spec.capability || OPERATION_CAPABILITY[name]);
          if (capability) assertDriverCapability(state.mount.driver, capability, { mount: state.parsed.mount });
        }
        return run(state);
      },
    });
  }

  _callOptions(options, context) {
    const opts = options && typeof options === 'object' ? options : {};
    const ctx = context && typeof context === 'object' ? context : {};
    return {
      ...opts,
      signal: opts.signal || ctx.signal,
      deadlineAt: opts.deadlineAt ?? ctx.deadlineAt,
      timeoutMs: opts.timeoutMs ?? ctx.timeoutMs,
      authContext: opts.authContext || ctx.authContext,
      tenantId: opts.tenantId || ctx.tenantId,
      correlationId: opts.correlationId || ctx.correlationId,
      requestId: opts.requestId || ctx.requestId,
      idempotencyKey: opts.idempotencyKey || ctx.idempotencyKey,
    };
  }

  async _audit(event, state) {
    try { return await this.audit.append(event); }
    catch (error) {
      this.metrics.inc('audit_failures_total', 1, { op: state.operation.operation });
      if (this.auditFailurePolicy === 'error') {
        throw await this._partialCommit(state, error, {
          uri: event.uri || null,
          objectCommitted: true,
          metadataCommitted: true,
          reason: 'audit-failed-after-commit',
        });
      }
      this.logger?.error?.('[RNFS] Audit event failed after operation commit', { operationId: state.operation.operationId, error: error?.message || String(error) });
      return null;
    }
  }

  async _partialCommit(state, cause, details) {
    const record = await this.reconciliation.record({
      ...details,
      operationId: state.operation.operationId,
      correlationId: state.operation.correlationId,
      operation: state.operation.operation,
      mount: state.operation.mount,
      state: 'pending',
    });
    this.metrics.inc('partial_failures_total', 1, { op: state.operation.operation, mount: state.operation.mount || 'none' });
    this.metrics.gauge('reconciliation_pending', await this.reconciliation.count({ state: 'pending' }));
    await this._emit('fs:reconciliation:required', {
      schemaVersion: 1,
      operationId: state.operation.operationId,
      correlationId: state.operation.correlationId,
      reconciliationId: record.id,
      operation: state.operation.operation,
      reason: record.reason,
    });
    return new RNFSPartialCommitError('Filesystem object operation committed but a dependent resource failed', {
      cause,
      committed: details.objectCommitted === true,
      operation: state.operation,
      delivery: DeliveryState.OUTCOME_UNKNOWN,
      details: { reconciliation: record, cause: { name: cause?.name, code: cause?.code || null, message: cause?.message || String(cause) } },
    });
  }

  _objectEvent(state, payload) {
    return {
      schemaVersion: 1,
      operationId: state.operation.operationId,
      correlationId: state.operation.correlationId,
      tenantId: state.operation.tenantId,
      actorId: state.operation.principalId,
      mount: state.operation.mount,
      ...payload,
    };
  }

  async _emit(event, payload) {
    const failures = [];
    for (const listener of this.rawListeners(event)) {
      try { await listener.call(this, payload); } catch (error) { failures.push(error); }
    }
    const bus = this._safeResolve('events');
    if (bus?.dispatch) {
      try { await bus.dispatch(event, payload); } catch (error) { failures.push(error); }
    }
    if (failures.length) {
      this.logger?.warn?.('[RNFS] Event listener failed', { event, count: failures.length, error: failures[0]?.message || String(failures[0]) });
      if (this.eventFailurePolicy === 'error') throw failures[0];
    }
  }

  _safeResolve(key) {
    try { return this.app?.resolve?.(key) ?? this.app?.container?.resolve?.(key); }
    catch { return null; }
  }
}

export function createRNFS(config = {}) { return new RNFS(config); }
```

## Change 2: `src/fs/src/fs/RNFSServiceProvider.js`

**File**: `src/fs/src/fs/RNFSServiceProvider.js`

**Anchor**: Locate this exact line or block:

```js
'use strict';

import { createRNFS } from './RNFS.js';

function safeResolve(app, key, fallback = null) {
  try { return app?.resolve?.(key) ?? fallback; } catch { return fallback; }
}
function safeConfig(config, key, fallback) {
  try {
    if (config?.get) {
      const v = config.get(key);
      return v === undefined ? fallback : v;
    }
  } catch {}
  return fallback;
}

export class RNFSServiceProvider {
  static dependencies = ['app'];
  static priority = 9;

  constructor(app) {
    this.app = app;
    this._fs = null;
  }

  register() {
    const app = this.app;
    app.singleton('fs', () => {
      if (this._fs) return this._fs;
      const config = safeResolve(app, 'config');
      const fsCfg = safeConfig(config, 'filesystem', safeConfig(config, 'fs', {})) || {};
      this._fs = createRNFS({
        ...fsCfg,
        app,
        logger: safeResolve(app, 'logger', console),
        keyResolver: fsCfg.keyResolver || safeResolve(app, 'fs.keyResolver', null),
      });
      return this._fs;
    });

    app.singleton('storage', () => app.resolve('fs'));
    app.singleton('files', () => app.resolve('fs'));
  }

  async boot() {
    await this.app.resolve('fs').init();
  }

  async teardown() {
    await this._fs?.close?.();
  }
}

export default RNFSServiceProvider;
```

**Action**: Replace it with:

**Payload**:

```js
'use strict';
// Canonical RNFS provider shared by standalone RNFS and RawNode Foundation.
import path from 'node:path';
import crypto from 'node:crypto';
import { createRNFS } from './RNFS.js';
import { setFilesystemFacadeApplication, clearFilesystemFacadeApplication } from './facades.js';

const TRUE = new Set(['1', 'true', 'yes', 'y', 'on', 'enabled', 'enable']);
const FALSE = new Set(['0', 'false', 'no', 'n', 'off', 'disabled', 'disable']);
const SECRET_KEY = /secret|token|password|private.?key|access.?key|credential|account.?key|sas|signature/i;
const S3_LIKE = new Set([
  's3', 'aws', 'spaces', 'digitalocean', 'digital-ocean', 'digitalocean-spaces',
  'digital-ocean-spaces', 'do', 'r2', 'cloudflare', 'cloudflare-r2', 'wasabi',
  'b2', 'backblaze', 'backblaze-b2', 'linode', 'linode-objects',
  'linode-object-storage', 'vultr', 'vultr-objects', 'scaleway', 'scaleway-objects',
  'minio', 'ceph', 'radosgw', 'garage', 'seaweedfs', 'oracle', 'oci',
  'google-s3', 'gcs-s3', 's3-compatible', 's3compatible', 's3compat',
  'object', 'objectstorage',
]);
const GCS_LIKE = new Set(['gcs', 'google', 'gcp', 'google-cloud-storage', 'firebase']);
const AZURE_LIKE = new Set(['azure', 'abs', 'blob', 'azure-blob']);
const WEBDAV_LIKE = new Set(['webdav', 'dav']);
const HTTP_LIKE = new Set(['http', 'https', 'cdn']);


const RESERVED_FILESYSTEM_SECTIONS = new Set([
  'enabled',
  'default',
  'failFast',
  'strictConfig',
  'autoDisableIncompleteMounts',
  'bootTimeoutMs',
  'closeTimeoutMs',
  'audit',
  'limits',
  'encryption',
  'health',
  'metrics',
  'tenancy',
  'policies',
  'metadata',
  'links',
  'compatibility',
  'execution',
  'network',
  'reconciliation',
  'integrity',
  'credentials',
  'transfers',
  'multipart',
  'quotas',
]);

const INVOCATION_STORAGE = Symbol.for('rawnode.foundation.invocation.storage');
const APPLICATION_INVOCATION_CONTEXT = Symbol.for('rawnode.foundation.invocation.context');

function currentInvocationContext(app = null) {
  try {
    const active = globalThis[INVOCATION_STORAGE]?.getStore?.();
    if (active && typeof active === 'object') return active;
  } catch {}
  const fallback = app?.[APPLICATION_INVOCATION_CONTEXT];
  return fallback && typeof fallback === 'object' ? fallback : null;
}

function allowsBackgroundAutoStart(app = null) {
  const context = currentInvocationContext(app);
  if (!context || context.kind !== 'console') return true;
  return context.allowBackgroundAutoStart === true;
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
}

function clone(value) {
  if (Array.isArray(value)) return value.map(clone);
  if (isPlainObject(value)) {
    const out = {};
    for (const [key, item] of Object.entries(value)) out[key] = clone(item);
    return out;
  }
  return value;
}

function deepMerge(base, ...sources) {
  const out = clone(isPlainObject(base) ? base : {});

  for (const source of sources) {
    if (!isPlainObject(source)) continue;

    for (const [key, value] of Object.entries(source)) {
      if (value === undefined) continue;
      if (isPlainObject(value) && isPlainObject(out[key])) out[key] = deepMerge(out[key], value);
      else out[key] = clone(value);
    }
  }

  return out;
}

function envString(name, fallback = undefined) {
  const value = process.env[name];
  if (value === undefined || value === null) return fallback;
  const str = String(value).trim();
  return str === '' ? fallback : str;
}

function envBool(name, fallback = undefined) {
  const value = envString(name);
  if (value === undefined) return fallback;
  const normalized = value.toLowerCase();
  if (TRUE.has(normalized)) return true;
  if (FALSE.has(normalized)) return false;
  return fallback;
}

function envInt(name, fallback = undefined) {
  const value = envString(name);
  if (value === undefined) return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.trunc(parsed) : fallback;
}

function parseBytes(value, fallback = 0) {
  if (value === undefined || value === null || value === '') return fallback;
  if (typeof value === 'number') return Number.isFinite(value) ? Math.max(0, Math.trunc(value)) : fallback;

  const match = /^\s*(\d+(?:\.\d+)?)\s*(b|kb|kib|mb|mib|gb|gib|tb|tib)?\s*$/i.exec(String(value));
  if (!match) return fallback;

  const amount = Number(match[1]);
  const unit = String(match[2] || 'b').toLowerCase();
  const scale = unit === 'tb' || unit === 'tib' ? 1024 ** 4
    : unit === 'gb' || unit === 'gib' ? 1024 ** 3
      : unit === 'mb' || unit === 'mib' ? 1024 ** 2
        : unit === 'kb' || unit === 'kib' ? 1024
          : 1;

  return Number.isFinite(amount) ? Math.max(0, Math.trunc(amount * scale)) : fallback;
}

function safeHas(app, key) {
  try { return !!app?.container?.has?.(key); } catch { return false; }
}

function safeResolve(app, key, fallback = null) {
  try {
    if (safeHas(app, key) || key === 'config' || key === 'app') {
      const value = app?.resolve?.(key);
      return value === undefined || value === null ? fallback : value;
    }
  } catch {}
  return fallback;
}

function safeConfigGet(config, key, fallback = undefined) {
  try {
    if (config && typeof config.get === 'function') {
      const value = config.get(key, fallback);
      return value === undefined ? fallback : value;
    }
  } catch {}
  return fallback;
}

function loggerCall(logger, method, ...args) {
  try {
    const fn = logger?.[method] || logger?.log;
    if (typeof fn === 'function') fn.apply(logger, args);
  } catch {}
}

function normalizeDriver(driver) {
  return String(driver || 'local').trim().toLowerCase();
}

function normalizeMountName(name) {
  return String(name || '').trim();
}

function normalizeObjectPath(value) {
  let out = String(value || '').replace(/\\/g, '/');
  out = out.replace(/^\/+/, '').replace(/\/+/g, '/');
  return out;
}

function legacyTenantSegment(tenantId) {
  return String(tenantId).replace(/[^a-zA-Z0-9_.-]/g, '_');
}

function collisionSafeTenantSegment(tenantId) {
  const raw = String(tenantId);
  const slug = legacyTenantSegment(raw).replace(/^[_\.]+|[_\.]+$/g, '').slice(0, 64) || 'tenant';
  const digest = crypto.createHash('sha256').update(raw, 'utf8').digest('hex').slice(0, 16);
  return `${slug}--${digest}`;
}

function tenantSegment(tenantId, strategy = 'legacy') {
  return String(strategy).toLowerCase() === 'hashed'
    ? collisionSafeTenantSegment(tenantId)
    : legacyTenantSegment(tenantId);
}

function uriForMount(mountName, mountCfg, objectPath = '') {
  const driver = normalizeDriver(mountCfg?.driver || mountCfg?.type);
  const scheme = mountCfg?.scheme || defaultSchemeForDriver(driver);
  return `${scheme}://${mountName}/${normalizeObjectPath(objectPath)}`;
}

function defaultSchemeForDriver(driver) {
  if (driver === 'local' || driver === 'file') return 'local';
  if (GCS_LIKE.has(driver)) return 'gcs';
  if (AZURE_LIKE.has(driver)) return 'azure';
  if (WEBDAV_LIKE.has(driver)) return 'webdav';
  if (driver === 'memory' || driver === 'mem' || driver === 'testing') return 'memory';
  if (HTTP_LIKE.has(driver)) return driver === 'https' ? 'https' : 'http';
  return 's3';
}

function isProd() {
  const env = String(process.env.APP_ENV || process.env.NODE_ENV || 'development').toLowerCase();
  return env === 'production' || env === 'prod';
}

function redact(value) {
  if (Array.isArray(value)) return value.map(redact);
  if (!isPlainObject(value)) return value;

  const out = {};
  for (const [key, item] of Object.entries(value)) {
    out[key] = SECRET_KEY.test(key) ? '[redacted]' : redact(item);
  }
  return out;
}

function credentialValue(cfg, key) {
  return cfg?.[key] ?? cfg?.credentials?.[key];
}

function hasCredentialPair(cfg) {
  return !!(credentialValue(cfg, 'accessKeyId') && credentialValue(cfg, 'secretAccessKey'));
}

function missingRequiredFields(name, cfg, defaultDisk) {
  const driver = normalizeDriver(cfg.driver || cfg.type);
  const missing = [];

  if (driver === 'local' || driver === 'file') {
    if (!cfg.root) missing.push('root');
    return missing;
  }

  if (driver === 'memory' || driver === 'mem' || driver === 'testing') return missing;

  if (S3_LIKE.has(driver)) {
    if (!cfg.bucket) missing.push('bucket');
    if ((driver === 'r2' || driver === 'cloudflare' || driver === 'cloudflare-r2') && !cfg.accountId && !cfg.endpoint) {
      missing.push('accountId|endpoint');
    }
    if (!hasCredentialPair(cfg)) missing.push('accessKeyId+secretAccessKey');
    return missing;
  }

  if (GCS_LIKE.has(driver)) {
    if (!cfg.bucket) missing.push('bucket');
    if (!cfg.clientEmail && !cfg.credentials?.clientEmail) missing.push('clientEmail');
    if (!cfg.privateKey && !cfg.credentials?.privateKey) missing.push('privateKey');
    return missing;
  }

  if (AZURE_LIKE.has(driver)) {
    if (!cfg.account) missing.push('account');
    if (!cfg.container) missing.push('container');
    if (!cfg.accountKey && !cfg.credentials?.accountKey) missing.push('accountKey');
    return missing;
  }

  if (WEBDAV_LIKE.has(driver) || HTTP_LIKE.has(driver)) {
    if (!cfg.baseUrl && !cfg.url && !cfg.endpoint) missing.push('baseUrl|url|endpoint');
    return missing;
  }

  if (name === defaultDisk && !cfg.driver) missing.push('driver');
  return missing;
}

function normalizePrivateKey(value) {
  if (typeof value !== 'string') return value;
  return value.includes('\\n') ? value.replace(/\\n/g, '\n') : value;
}

function bindSingleton(app, key, factory) {
  if (typeof app?.singleton === 'function') return app.singleton(key, factory);
  return app?.container?.singleton?.(key, factory);
}

function defineAppHelper(app, key, value) {
  if (!app || typeof app[key] === 'function') return;
  try {
    Object.defineProperty(app, key, {
      configurable: true,
      enumerable: false,
      writable: false,
      value,
    });
  } catch {}
}

function applyContainerAlias(app, alias, target) {
  try {
    const container = app?.container || app;
    if (typeof container?.alias === 'function') {
      container.alias(alias, target);
      return true;
    }
  } catch {}
  return false;
}

class TimeoutError extends Error {
  constructor(message) {
    super(message);
    this.name = 'TimeoutError';
    this.code = 'RNFS_PROVIDER_TIMEOUT';
  }
}

export class RawNodeStorageManager {
  constructor(provider) {
    this.provider = provider;
    this._disks = new Map();
  }

  engine() { return this.provider.fs(); }
  config() { return this.provider.config(); }
  defaultDisk() { return this.config().default; }
  mountUri(name, objectPath = '') { return this.provider.mountUri(name, objectPath); }

  disk(name = this.defaultDisk()) {
    const diskName = normalizeMountName(name || this.defaultDisk());
    if (!this._disks.has(diskName)) this._disks.set(diskName, new RawNodeStorageDisk(this.provider, diskName));
    return this._disks.get(diskName);
  }

  forTenant(tenantId, options = {}) {
    return new RawNodeTenantStorageManager(this.provider, String(tenantId || '').trim(), options);
  }

  read(uri, opts, ctx) { return this.engine().read(uri, opts, ctx); }
  get(uri, opts, ctx) { return this.read(uri, opts, ctx); }
  write(uri, input, opts, ctx) { return this.engine().write(uri, input, opts, ctx); }
  put(uri, input, opts, ctx) { return this.write(uri, input, opts, ctx); }
  append(uri, input, opts, ctx) { return this.engine().append(uri, input, opts, ctx); }
  copy(src, dst, opts, ctx) { return this.engine().copy(src, dst, opts, ctx); }
  move(src, dst, opts, ctx) { return this.engine().move(src, dst, opts, ctx); }
  remove(uri, opts, ctx) { return this.engine().remove(uri, opts, ctx); }
  delete(uri, opts, ctx) { return this.remove(uri, opts, ctx); }
  mkdir(uri, opts, ctx) { return this.engine().mkdir(uri, opts, ctx); }
  exists(uri, opts, ctx) { return this.engine().exists(uri, opts, ctx); }
  stat(uri, opts, ctx) { return this.engine().stat(uri, opts, ctx); }
  list(uri, opts, ctx) { return this.engine().list(uri, opts, ctx); }
  presign(uri, opts, ctx) { return this.engine().presign(uri, opts, ctx); }
  temporaryUrl(uri, opts = {}, ctx) { return this.presign(uri, { method: 'GET', ...opts }, ctx); }
  setMetadata(uri, patch, opts, ctx) { return this.engine().setMetadata(uri, patch, opts, ctx); }
  getMetadata(uri, opts, ctx) { return this.engine().getMetadata(uri, opts, ctx); }
  search(filter, opts, ctx) { return this.engine().search(filter, opts, ctx); }
  searchPage(filter, opts, ctx) { return this.engine().search(filter, { ...(opts || {}), page: true }, ctx); }
  verify(uri, opts, ctx) { return this.engine().verify(uri, opts, ctx); }
  getBuffer(uri, opts, ctx) { return this.engine().getBuffer(uri, opts, ctx); }
  getText(uri, opts, ctx) { return this.engine().getText(uri, opts, ctx); }
  capabilities(name) { return this.engine().capabilities(name); }
  execution(options) { return this.engine().executionSnapshot(options); }
  reconciliation(options) { return this.engine().reconciliationStatus(options); }
  metrics() { return this.provider.metrics(); }
  health(opts) { return this.provider.health(opts); }
}

export class RawNodeStorageDisk {
  constructor(provider, name, prefix = '') {
    this.provider = provider;
    this.name = name;
    this.prefix = normalizeObjectPath(prefix);
  }

  uri(objectPath = '') {
    const pathPart = normalizeObjectPath([this.prefix, objectPath].filter(Boolean).join('/'));
    return this.provider.mountUri(this.name, pathPart);
  }

  read(path, opts, ctx) { return this.provider.fs().read(this.uri(path), opts, ctx); }
  get(path, opts, ctx) { return this.read(path, opts, ctx); }
  write(path, input, opts, ctx) { return this.provider.fs().write(this.uri(path), input, opts, ctx); }
  put(path, input, opts, ctx) { return this.write(path, input, opts, ctx); }
  append(path, input, opts, ctx) { return this.provider.fs().append(this.uri(path), input, opts, ctx); }
  remove(path, opts, ctx) { return this.provider.fs().remove(this.uri(path), opts, ctx); }
  delete(path, opts, ctx) { return this.remove(path, opts, ctx); }
  mkdir(path = '', opts, ctx) { return this.provider.fs().mkdir(this.uri(path), opts, ctx); }
  exists(path, opts, ctx) { return this.provider.fs().exists(this.uri(path), opts, ctx); }
  stat(path, opts, ctx) { return this.provider.fs().stat(this.uri(path), opts, ctx); }
  list(path = '', opts, ctx) { return this.provider.fs().list(this.uri(path), opts, ctx); }
  presign(path, opts, ctx) { return this.provider.fs().presign(this.uri(path), opts, ctx); }
  temporaryUrl(path, opts = {}, ctx) { return this.presign(path, { method: 'GET', ...opts }, ctx); }
  setMetadata(path, patch, opts, ctx) { return this.provider.fs().setMetadata(this.uri(path), patch, opts, ctx); }
  getMetadata(path, opts, ctx) { return this.provider.fs().getMetadata(this.uri(path), opts, ctx); }
  copy(srcPath, dstPath, opts, ctx) { return this.provider.fs().copy(this.uri(srcPath), this.uri(dstPath), opts, ctx); }
  move(srcPath, dstPath, opts, ctx) { return this.provider.fs().move(this.uri(srcPath), this.uri(dstPath), opts, ctx); }
  verify(path, opts, ctx) { return this.provider.fs().verify(this.uri(path), opts, ctx); }
  getBuffer(path, opts, ctx) { return this.provider.fs().getBuffer(this.uri(path), opts, ctx); }
  getText(path, opts, ctx) { return this.provider.fs().getText(this.uri(path), opts, ctx); }
  capabilities() { return this.provider.fs().capabilities(this.name); }
}

export class RawNodeTenantStorageManager {
  constructor(provider, tenantId, options = {}) {
    if (!tenantId) throw new Error('[RNFS] tenantId is required for tenant storage');
    const configured = provider.config().tenancy || {};
    const prefix = options.prefix || configured.prefix || 'tenants';
    const strategy = options.strategy || configured.pathStrategy || configured.strategy || 'legacy';
    this.provider = provider;
    this.rawTenantId = String(tenantId);
    this.tenantId = tenantSegment(this.rawTenantId, strategy);
    this.strategy = strategy;
    this.prefix = normalizeObjectPath(`${prefix}/${this.tenantId}`);
    this._disks = new Map();
  }

  disk(name = this.provider.config().default) {
    const diskName = normalizeMountName(name || this.provider.config().default);
    if (!this._disks.has(diskName)) {
      this._disks.set(diskName, new RawNodeStorageDisk(this.provider, diskName, this.prefix));
    }
    return this._disks.get(diskName);
  }
}

export class RNFSServiceProvider {
  static dependencies = ['app'];
  static priority = 9;
  static provides = [
    'fs',
    'rnfs',
    'filesystem',
    'storage',
    'files',
    'storage.manager',
    'fs.config',
    'fs.health',
    'fs.metrics',
    'fs.capabilities',
  ];

  constructor(app) {
    this.app = app;
    this._fs = null;
    this._storage = null;
    this._config = null;
    this._booted = false;
    this._closed = false;
    this._closing = null;
    this._bootError = null;
    this._healthTimer = null;
    this._healthRunning = false;
    this._boundEvents = false;
  }

  register() {
    const app = this.app;
    setFilesystemFacadeApplication(app);

    // Bind exactly one engine and one storage manager. Compatibility names are
    // aliases when the container supports aliases, otherwise singleton
    // delegators that resolve the canonical instance.
    bindSingleton(app, 'fs.config', () => this.config());
    bindSingleton(app, 'fs', () => this.fs());
    bindSingleton(app, 'storage.manager', () => this.storage());
    bindSingleton(app, 'storage', () => this.storage());

    for (const alias of ['rnfs', 'RNFS', 'filesystem', 'FileSystem']) {
      if (!applyContainerAlias(app, alias, 'fs')) bindSingleton(app, alias, () => this.fs());
    }
    for (const alias of ['Storage', 'files', 'Files']) {
      if (!applyContainerAlias(app, alias, 'storage')) bindSingleton(app, alias, () => this.storage());
    }

    bindSingleton(app, 'fs.health', () => ({ check: (options = {}) => this.health(options) }));
    bindSingleton(app, 'fs.metrics', () => ({
      snapshot: () => this.metrics(),
      prometheus: (options = {}) => this.prometheus(options),
    }));
    bindSingleton(app, 'fs.capabilities', () => ({
      snapshot: (name = null) => this.fs().capabilities(name),
    }));

    defineAppHelper(app, 'fs', () => this.fs());
    defineAppHelper(app, 'storage', () => this.storage());
    defineAppHelper(app, 'disk', (name) => this.storage().disk(name));
  }

  async init() {
    this.config();
    await this._dispatch('fs:provider:init', {
      default: this._config.default,
      mounts: Object.keys(this._config.mounts || {}),
    });
  }

  async boot(context = {}) {
    if (this._booted) return;
    const startBackground = context.startBackground ?? allowsBackgroundAutoStart(this.app);

    const cfg = this.config();
    if (cfg.enabled === false) {
      loggerCall(this._logger(), 'warn', '[RNFS] Filesystem provider is disabled by configuration.');
      await this._dispatch('fs:disabled', { reason: 'configuration' });
      return;
    }

    await this._dispatch('fs:booting', { default: cfg.default, mounts: Object.keys(cfg.mounts || {}) });

    try {
      const fs = this.fs();
      await this._withTimeout(Promise.resolve(fs.init?.()), cfg.bootTimeoutMs, 'RNFS init');
      this._booted = true;
      this._closed = false;
      this._bootError = null;
      this._bindFsEvents();
      if (startBackground) this._startHealthHeartbeat();

      loggerCall(this._logger(), 'info', '[RNFS] Ready', {
        default: cfg.default,
        mounts: Object.keys(cfg.mounts || {}),
      });

      await this._dispatch('fs:ready', { default: cfg.default, mounts: Object.keys(cfg.mounts || {}) });
    } catch (error) {
      this._bootError = error;
      loggerCall(this._logger(), 'error', '[RNFS] Boot failed', error);
      await this._dispatch('fs:failed', { error });
      if (cfg.failFast !== false) throw error;
    }
  }

  async teardown() {
    if (this._closing) return this._closing;

    this._closing = (async () => {
      this._stopHealthHeartbeat();

      const fs = this._fs;
      if (!fs || this._closed) return;

      const cfg = this._config || {};
      await this._dispatch('fs:closing', { default: cfg.default });

      try {
        await this._withTimeout(Promise.resolve(fs.close?.()), cfg.closeTimeoutMs || 10_000, 'RNFS close');
        this._closed = true;
        this._booted = false;
        await this._dispatch('fs:closed', { default: cfg.default });
      } catch (error) {
        loggerCall(this._logger(), 'error', '[RNFS] Close failed', error);
        await this._dispatch('fs:close:failed', { error });
        throw error;
      }
    })().finally(() => {
      this._closing = null;
    });

    const result = await this._closing;
    clearFilesystemFacadeApplication(this.app);
    return result;
  }

  config() {
    if (this._config) return this._config;
    this._config = this._resolveConfig();
    return this._config;
  }

  fs() {
    if (this._fs) return this._fs;

    const cfg = this.config();
    const logger = this._logger();
    const keyResolver = this._resolveKeyResolver(cfg);

    this._fs = createRNFS({
      ...cfg,
      app: this.app,
      logger,
      keyResolver,
    });

    return this._fs;
  }

  storage() {
    if (!this._storage) this._storage = new RawNodeStorageManager(this);
    return this._storage;
  }

  mountUri(mountName, objectPath = '') {
    const cfg = this.config();
    const name = normalizeMountName(mountName || cfg.default);
    const mount = cfg.mounts?.[name];
    if (!mount) throw new Error(`[RNFS] Unknown filesystem mount '${name}'.`);
    return uriForMount(name, mount, objectPath);
  }

  metrics() {
    const fs = this._fs;
    if (!fs) return { counters: {}, gauges: {}, histograms: {} };
    if (typeof fs.snapshotMetrics === 'function') return fs.snapshotMetrics();
    if (typeof fs.metrics?.snapshot === 'function') return fs.metrics.snapshot();
    return { counters: {}, gauges: {}, histograms: {} };
  }

  prometheus(options = {}) {
    const cfg = this.config();
    const fs = this._fs;
    const opts = { prefix: cfg.metrics?.prefix || 'rawnode_fs', ...options };
    if (fs && typeof fs.prometheusMetrics === 'function') return fs.prometheusMetrics(opts);
    if (fs && typeof fs.metrics?.prometheus === 'function') return fs.metrics.prometheus(opts);
    return '';
  }

  async health(options = {}) {
    const cfg = this.config();
    const fs = this._fs;
    const probe = options.probe ?? cfg.health?.probe ?? false;
    const timeoutMs = Number(options.timeoutMs || cfg.health?.timeoutMs || 1_000);

    const result = {
      service: 'rnfs',
      status: 'ok',
      availability: 'ready',
      enabled: cfg.enabled !== false,
      ready: this._booted && !!fs,
      default: cfg.default,
      bootError: this._bootError ? this._serializeError(this._bootError) : null,
      mounts: {},
      metrics: options.metrics === true ? this.metrics() : undefined,
      checkedAt: new Date().toISOString(),
    };

    if (cfg.enabled === false) { result.status = 'disabled'; result.availability = 'unavailable'; }
    if (!fs && cfg.enabled !== false) { result.status = 'down'; result.availability = 'unavailable'; }
    if (this._bootError) { result.status = 'down'; result.availability = 'unavailable'; }

    const mounts = fs?.mounts instanceof Map ? fs.mounts : new Map();
    for (const [name, mount] of mounts.entries()) {
      const entry = {
        status: 'ok',
        name,
        scheme: mount.scheme || null,
        driver: mount.driverName || mount.driver?.constructor?.name || null,
        readOnly: mount.driver?.readOnly === true,
        capabilities: typeof mount.driver?.describeCapabilities === 'function'
          ? mount.driver.describeCapabilities()
          : (mount.driver?.capabilities ? [...mount.driver.capabilities] : []),
      };

      if (probe) {
        try {
          await this._withTimeout(this._probeMount(name, mount, cfg), timeoutMs, `RNFS health probe ${name}`);
        } catch (error) {
          entry.status = 'down';
          entry.error = this._serializeError(error);
          if (result.status === 'ok') result.status = 'degraded';
          result.availability = 'degraded';
        }
      }

      result.mounts[name] = entry;
    }

    if (cfg.enabled !== false && Object.keys(result.mounts).length === 0) { result.status = 'down'; result.availability = 'unavailable'; }
    if (result.status === 'ok' && result.ready === false && cfg.enabled !== false) { result.status = 'degraded'; result.availability = 'degraded'; }

    return result;
  }

  _resolveConfig() {
    const app = this.app;
    const logger = this._logger();
    const config = safeResolve(app, 'config', null);
    const fromFs = safeConfigGet(config, 'fs', {});
    const fromFilesystem = safeConfigGet(config, 'filesystem', {});
    const fromFilesystems = safeConfigGet(config, 'filesystems', {});

    const production = isProd();
    const base = {
      enabled: true,
      default: 'local',
      failFast: production,
      strictConfig: false,
      autoDisableIncompleteMounts: true,
      bootTimeoutMs: 15_000,
      closeTimeoutMs: 10_000,
      audit: { enabled: true, dir: './storage/logs/rnfs' },
      limits: { maxBytes: 0 },
      encryption: { enabled: false },
      metadata: { driver: 'memory', collection: 'rnfs_objects' },
      compatibility: { profile: production ? 'production' : 'compat' },
      policies: { defaultEffect: production ? 'deny' : 'allow', roles: {}, rules: [] },
      execution: {
        maxConcurrent: 64,
        maxQueued: 2_048,
        maxInFlightBytes: 512 * 1024 * 1024,
        maxQueuedBytes: 2 * 1024 * 1024 * 1024,
        defaultTimeoutMs: 30_000,
      },
      network: {
        allowHttp: !production,
        allowPrivateNetworks: !production,
        maxResponseBytes: 8 * 1024 * 1024,
      },
      reconciliation: { maxRecords: 10_000 },
      health: { enabled: true, probe: false, timeoutMs: 1_000, heartbeatMs: 0, probeUris: {} },
      metrics: { enabled: true, prefix: 'rawnode_fs', historyLimit: 2048, maxSeries: 4096 },
      tenancy: { enabled: true, prefix: 'tenants', pathStrategy: production ? 'hashed' : 'legacy' },
      mounts: {},
    };

    let cfg = deepMerge(base, fromFilesystems, fromFs, fromFilesystem);

    cfg.enabled = envBool('FS_ENABLED', cfg.enabled);
    cfg.default = envString('FS_DEFAULT_DISK', envString('FILESYSTEM_DISK', cfg.default));
    cfg.failFast = envBool('FS_FAIL_FAST', cfg.failFast);
    cfg.strictConfig = envBool('FS_STRICT_CONFIG', cfg.strictConfig);
    cfg.autoDisableIncompleteMounts = envBool('FS_AUTO_DISABLE_INCOMPLETE_MOUNTS', cfg.autoDisableIncompleteMounts);
    cfg.bootTimeoutMs = envInt('FS_BOOT_TIMEOUT_MS', cfg.bootTimeoutMs);
    cfg.closeTimeoutMs = envInt('FS_CLOSE_TIMEOUT_MS', cfg.closeTimeoutMs);
    cfg.audit.enabled = envBool('FS_AUDIT', cfg.audit.enabled);
    cfg.audit.dir = envString('FS_AUDIT_DIR', cfg.audit.dir);
    cfg.limits.maxBytes = parseBytes(envString('FS_MAX_BYTES'), parseBytes(cfg.limits.maxBytes, 0));
    cfg.encryption.enabled = envBool('FS_ENCRYPTION', cfg.encryption.enabled);
    cfg.metadata.driver = envString('FS_METADATA_DRIVER', cfg.metadata.driver);
    cfg.metadata.collection = envString('FS_METADATA_COLLECTION', cfg.metadata.collection);
    cfg.health.probe = envBool('FS_HEALTH_PROBE', cfg.health.probe);
    cfg.health.timeoutMs = envInt('FS_HEALTH_TIMEOUT_MS', cfg.health.timeoutMs);
    cfg.health.heartbeatMs = envInt('FS_HEALTH_HEARTBEAT_MS', cfg.health.heartbeatMs);
    cfg.metrics.prefix = envString('FS_METRICS_PREFIX', cfg.metrics.prefix);
    cfg.execution.maxConcurrent = envInt('FS_MAX_CONCURRENT', cfg.execution.maxConcurrent);
    cfg.execution.maxQueued = envInt('FS_MAX_QUEUED', cfg.execution.maxQueued);
    cfg.execution.maxInFlightBytes = parseBytes(envString('FS_MAX_INFLIGHT_BYTES'), cfg.execution.maxInFlightBytes);
    cfg.execution.maxQueuedBytes = parseBytes(envString('FS_MAX_QUEUED_BYTES'), cfg.execution.maxQueuedBytes);
    cfg.execution.defaultTimeoutMs = envInt('FS_OPERATION_TIMEOUT_MS', cfg.execution.defaultTimeoutMs);
    cfg.network.allowHttp = envBool('FS_NETWORK_ALLOW_HTTP', cfg.network.allowHttp);
    cfg.network.allowPrivateNetworks = envBool('FS_NETWORK_ALLOW_PRIVATE', cfg.network.allowPrivateNetworks);
    cfg.network.maxResponseBytes = parseBytes(envString('FS_NETWORK_MAX_RESPONSE_BYTES'), cfg.network.maxResponseBytes);
    cfg.audit.maxQueuedBytes = parseBytes(cfg.audit.maxQueuedBytes, 16 * 1024 * 1024);
    cfg.audit.maxEventBytes = parseBytes(cfg.audit.maxEventBytes, 64 * 1024);
    cfg.metadata.maxRecordBytes = parseBytes(cfg.metadata.maxRecordBytes, 256 * 1024);
    cfg.tenancy.pathStrategy = envString('FS_TENANT_PATH_STRATEGY', cfg.tenancy.pathStrategy);

    if (!isPlainObject(cfg.mounts) || Object.keys(cfg.mounts).length === 0) {
      cfg.mounts = {
        local: {
          driver: 'local',
          root: process.env.FS_LOCAL_ROOT || './storage/app',
          fsync: process.env.FS_LOCAL_FSYNC !== 'false',
          followSymlinks: false,
        },
      };
      cfg.default = cfg.default || 'local';
    }

    cfg.mounts = this._normalizeMounts(cfg, logger);

    if (!cfg.mounts[cfg.default]) {
      const message = `[RNFS] Default filesystem disk '${cfg.default}' is not configured or was disabled.`;
      if (cfg.failFast !== false) throw new Error(message);
      loggerCall(logger, 'warn', message);
    }

    if (cfg.metadata?.driver && ['rawmongo', 'mongo'].includes(String(cfg.metadata.driver).toLowerCase()) && !cfg.metadata.client) {
      cfg.metadata.client = safeResolve(app, 'rawmongo') || safeResolve(app, 'mongo') || safeResolve(app, 'db') || safeResolve(app, 'database');
    }

    return cfg;
  }

  _normalizeMounts(cfg, logger) {
    const out = {};
    const rootPath = this.app?.rootPath || process.cwd();

    for (const [rawName, rawMount] of Object.entries(cfg.mounts || {})) {
      const name = normalizeMountName(rawName);
      if (!name || rawMount === false || rawMount?.enabled === false) continue;
            /*
       * Detect framework configuration sections accidentally nested under
       * filesystem.mounts.
       *
       * A legitimate mount may still use one of these names when it explicitly
       * declares a driver or type.
       */
      if (
        RESERVED_FILESYSTEM_SECTIONS.has(name) &&
        !rawMount?.driver &&
        !rawMount?.type
      ) {
        const message =
          `[RNFS] Filesystem configuration section '${name}' was placed inside ` +
          `filesystem.mounts. Move it to filesystem.${name}.`;

        if (cfg.strictConfig === true || cfg.failFast !== false) {
          throw new Error(message);
        }

        loggerCall(logger, 'warn', `${message} Section ignored.`);
        continue;
      }

      const mount = { ...(rawMount || {}) };
      mount.name = name;
      mount.driver = normalizeDriver(mount.driver || mount.type || 'local');
      mount.scheme = mount.scheme || defaultSchemeForDriver(mount.driver);
      mount.network = deepMerge(cfg.network || {}, mount.network || {});
      mount.httpOptions = deepMerge(cfg.http || {}, mount.httpOptions || {});

      if ((mount.driver === 'local' || mount.driver === 'file') && mount.root) {
        mount.root = path.isAbsolute(String(mount.root)) ? String(mount.root) : path.resolve(rootPath, String(mount.root));
      }

      if (!mount.credentials && (mount.accessKeyId || mount.secretAccessKey || mount.sessionToken)) {
        mount.credentials = {
          accessKeyId: mount.accessKeyId,
          secretAccessKey: mount.secretAccessKey,
          sessionToken: mount.sessionToken,
        };
      }

      if (mount.privateKey) mount.privateKey = normalizePrivateKey(mount.privateKey);
      if (mount.credentials?.privateKey) mount.credentials.privateKey = normalizePrivateKey(mount.credentials.privateKey);

      if (mount.maxBytes !== undefined) mount.maxBytes = parseBytes(mount.maxBytes, 0);

      const missing = missingRequiredFields(name, mount, cfg.default);
      const required = mount.required === true || name === cfg.default || cfg.strictConfig === true;

      if (missing.length > 0) {
        const message = `[RNFS] Mount '${name}' (${mount.driver}) is missing: ${missing.join(', ')}`;
        if (required || cfg.autoDisableIncompleteMounts === false) {
          if (cfg.failFast !== false) throw new Error(message);
          loggerCall(logger, 'warn', message);
        } else {
          loggerCall(logger, 'warn', `${message}. Mount disabled until configured.`);
          continue;
        }
      }

      out[name] = mount;
    }

    return out;
  }

  _resolveKeyResolver(cfg) {
    if (typeof cfg.keyResolver === 'function') return cfg.keyResolver;
    if (typeof cfg.encryption?.keyResolver === 'function') return cfg.encryption.keyResolver;

    const bound = safeResolve(this.app, 'fs.keyResolver') || safeResolve(this.app, 'keyResolver');
    if (typeof bound === 'function') return bound;
    if (bound && typeof bound.resolve === 'function') return (ctx) => bound.resolve(ctx);

    const rawKey = envString('FS_ENCRYPTION_KEY');
    const rawKeyId = envString('FS_ENCRYPTION_KEY_ID', 'env');
    if (!rawKey) return null;

    let key;
    if (/^[a-f0-9]{64}$/i.test(rawKey)) key = Buffer.from(rawKey, 'hex');
    else key = Buffer.from(rawKey, 'base64');

    if (key.length !== 32) {
      const msg = '[RNFS] FS_ENCRYPTION_KEY must decode to exactly 32 bytes for AES-256-GCM.';
      if (cfg.failFast !== false) throw new Error(msg);
      loggerCall(this._logger(), 'warn', msg);
      return null;
    }

    return () => ({ key, keyId: rawKeyId });
  }

  async _probeMount(name, mount, cfg) {
    const probeUri = cfg.health?.probeUris?.[name] || mount.config?.probeUri || mount.config?.healthUri;
    if (probeUri && typeof this._fs?.exists === 'function') await this._fs.exists(probeUri);
    else if (typeof mount.driver?.healthCheck === 'function') await mount.driver.healthCheck({ name, mount });
  }

  _bindFsEvents() {
    if (this._boundEvents || !this._fs) return;
    this._boundEvents = true;

    if (typeof this._fs.on === 'function') {
      this._fs.on('error', (error) => {
        loggerCall(this._logger(), 'error', '[RNFS] Runtime error', error);
        this._dispatch('fs:error', { error }).catch(() => {});
      });
    }
  }

  _startHealthHeartbeat() {
    const cfg = this.config();
    const interval = Number(cfg.health?.heartbeatMs || 0);
    if (!interval || interval < 1_000 || this._healthTimer) return;

    this._healthTimer = setInterval(async () => {
      if (this._healthRunning) return;
      this._healthRunning = true;
      try {
        const health = await this.health({ probe: cfg.health?.probe === true });
        if (health.status !== 'ok') loggerCall(this._logger(), 'warn', '[RNFS] Health degraded', redact(health));
        await this._dispatch('fs:health', health);
      } catch (error) {
        loggerCall(this._logger(), 'error', '[RNFS] Health check failed', error);
      } finally {
        this._healthRunning = false;
      }
    }, interval);

    this._healthTimer.unref?.();
  }

  _stopHealthHeartbeat() {
    if (this._healthTimer) clearInterval(this._healthTimer);
    this._healthTimer = null;
    this._healthRunning = false;
  }

  async _dispatch(event, payload = {}) {
    const events = safeResolve(this.app, 'events');
    const data = { ...payload, provider: 'RNFSServiceProvider' };

    try {
      if (events && typeof events.dispatch === 'function') return await events.dispatch(event, data);
      if (events && typeof events.emit === 'function') return events.emit(event, data);
    } catch (error) {
      loggerCall(this._logger(), 'debug', `[RNFS] Event dispatch failed for ${event}`, error);
    }
  }

  _logger() {
    return safeResolve(this.app, 'log') || safeResolve(this.app, 'logger') || console;
  }

  _serializeError(error) {
    if (!error) return null;
    return {
      name: error.name || 'Error',
      message: error.message || String(error),
      code: error.code || undefined,
      status: error.status || undefined,
      retryable: error.retryable === true,
    };
  }

  _withTimeout(promise, timeoutMs, label) {
    const ms = Number(timeoutMs || 0);
    if (!ms || ms < 1) return promise;

    let timer;
    return Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new TimeoutError(`${label} timed out after ${ms}ms`)), ms);
      }),
    ]).finally(() => clearTimeout(timer));
  }
}

export default RNFSServiceProvider;
```

## Change 3: `src/fs/src/fs/consistency/ReconciliationRegistry.js`

**File**: `src/fs/src/fs/consistency/ReconciliationRegistry.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import { randomUUID } from 'node:crypto';

function clone(value) {
  try { return structuredClone(value); }
  catch { return JSON.parse(JSON.stringify(value)); }
}

export class ReconciliationRegistry {
  constructor(options = {}) {
    this.repository = options.repository || null;
    this.maxItems = Math.max(1, Number(options.maxItems || 10_000));
    this.items = new Map();
    this.order = [];
  }

  async record(input = {}) {
    const entry = Object.freeze({
      schemaVersion: 1,
      id: String(input.id || randomUUID()),
      operationId: input.operationId || null,
      correlationId: input.correlationId || null,
      operation: input.operation || 'unknown',
      state: input.state || 'pending',
      uri: input.uri || null,
      source: input.source || null,
      destination: input.destination || null,
      mount: input.mount || null,
      reason: input.reason || 'cross-resource-commit-failed',
      objectCommitted: input.objectCommitted === true,
      metadataCommitted: input.metadataCommitted === true,
      sourceDeleted: input.sourceDeleted == null ? null : input.sourceDeleted === true,
      details: clone(input.details || {}),
      createdAt: input.createdAt || new Date().toISOString(),
      updatedAt: input.updatedAt || new Date().toISOString(),
    });
    if (this.repository?.record) return await this.repository.record(entry);
    this.items.set(entry.id, entry);
    this.order.push(entry.id);
    while (this.order.length > this.maxItems) {
      const id = this.order.shift();
      this.items.delete(id);
    }
    return clone(entry);
  }

  async list(options = {}) {
    if (this.repository?.list) return await this.repository.list(options);
    const limit = Math.max(1, Math.min(1000, Number(options.limit || 100)));
    const state = options.state || null;
    const output = [];
    for (let index = this.order.length - 1; index >= 0 && output.length < limit; index--) {
      const entry = this.items.get(this.order[index]);
      if (!entry || (state && entry.state !== state)) continue;
      output.push(clone(entry));
    }
    return output;
  }

  async resolve(id, details = {}) {
    if (this.repository?.resolve) return await this.repository.resolve(id, details);
    const current = this.items.get(String(id));
    if (!current) return null;
    const next = Object.freeze({
      ...current,
      state: 'resolved',
      resolution: clone(details),
      updatedAt: new Date().toISOString(),
    });
    this.items.set(next.id, next);
    return clone(next);
  }

  async count(options = {}) {
    if (this.repository?.count) return await this.repository.count(options);
    if (!options.state) return this.items.size;
    let count = 0;
    for (const entry of this.items.values()) if (entry.state === options.state) count++;
    return count;
  }

  async health() {
    if (this.repository?.health) return await this.repository.health();
    return { ok: true, state: 'ready', pending: await this.count({ state: 'pending' }), durable: false };
  }

  async close() { await this.repository?.close?.(); }
}

export default ReconciliationRegistry;
```

## Change 4: `src/fs/src/fs/consistency/index.js`

**File**: `src/fs/src/fs/consistency/index.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';
export * from './ReconciliationRegistry.js';
```

## Change 5: `src/fs/src/fs/contracts/capabilities.js`

**File**: `src/fs/src/fs/contracts/capabilities.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import { RNFSCapabilityError, readOnly } from '../errors.js';

export const StorageCapability = Object.freeze({
  READ: 'read',
  RANGE_READ: 'range.read',
  WRITE: 'write',
  APPEND: 'append',
  REMOVE: 'remove',
  MKDIR: 'mkdir',
  STAT: 'stat',
  EXISTS: 'exists',
  LIST: 'list',
  PRESIGN: 'presign',
  COPY: 'copy',
  MOVE: 'move',
  MULTIPART: 'multipart',
  MULTIPART_CREATE: 'multipart.create',
  MULTIPART_UPLOAD_PART: 'multipart.uploadPart',
  MULTIPART_COMPLETE: 'multipart.complete',
  MULTIPART_ABORT: 'multipart.abort',
  CONDITIONAL_READ: 'conditional.read',
  CONDITIONAL_WRITE: 'conditional.write',
  NATIVE_METADATA: 'metadata.native',
  NATIVE_ACL: 'acl.native',
  CHECKSUM: 'checksum',
  SERVER_COPY: 'copy.serverSide',
  ATOMIC_REPLACE: 'atomic.replace',
  ATOMIC_MOVE: 'atomic.move',
});

const MULTIPART_CHILDREN = Object.freeze([
  StorageCapability.MULTIPART_CREATE,
  StorageCapability.MULTIPART_UPLOAD_PART,
  StorageCapability.MULTIPART_COMPLETE,
  StorageCapability.MULTIPART_ABORT,
]);
const LEGACY_ALIASES = Object.freeze({
  range: StorageCapability.RANGE_READ,
  rangeRead: StorageCapability.RANGE_READ,
  multipartCreate: StorageCapability.MULTIPART_CREATE,
  uploadPart: StorageCapability.MULTIPART_UPLOAD_PART,
  completeMultipart: StorageCapability.MULTIPART_COMPLETE,
  abortMultipart: StorageCapability.MULTIPART_ABORT,
  serverCopy: StorageCapability.SERVER_COPY,
  atomicReplace: StorageCapability.ATOMIC_REPLACE,
  atomicMove: StorageCapability.ATOMIC_MOVE,
});

export function normalizeCapability(value) {
  const capability = String(value || '').trim();
  return LEGACY_ALIASES[capability] || capability;
}

export function normalizeCapabilities(values = []) {
  const output = new Set();
  for (const value of values instanceof Set ? values : (Array.isArray(values) ? values : [values])) {
    const capability = normalizeCapability(value);
    if (!capability) continue;
    output.add(capability);
    if (capability === StorageCapability.MULTIPART) for (const child of MULTIPART_CHILDREN) output.add(child);
  }
  if (MULTIPART_CHILDREN.every((capability) => output.has(capability))) output.add(StorageCapability.MULTIPART);
  return output;
}

export class ReadonlyCapabilitySet extends Set {
  constructor(values = []) {
    super();
    this._locked = false;
    for (const value of normalizeCapabilities(values)) Set.prototype.add.call(this, value);
    this._locked = true;
    Object.freeze(this);
  }
  add(value) { if (this._locked) throw new TypeError('Driver capability set is immutable'); return super.add(value); }
  delete() { if (this._locked) throw new TypeError('Driver capability set is immutable'); return false; }
  clear() { if (this._locked) throw new TypeError('Driver capability set is immutable'); }
}

export function normalizeCapabilityDetails(capabilities, details = {}, defaults = {}) {
  const output = {};
  for (const capability of normalizeCapabilities(capabilities)) {
    const alias = Object.keys(LEGACY_ALIASES).find((key) => LEGACY_ALIASES[key] === capability);
    const supplied = details[capability] || details[alias] || {};
    const shorthand = descriptorShorthand(details, capability);
    output[capability] = Object.freeze({
      supported: true,
      implementation: supplied.implementation || shorthand.implementation || defaults.implementation || 'native',
      consistency: supplied.consistency || shorthand.consistency || defaults.consistency || 'driver-defined',
      atomicity: supplied.atomicity || shorthand.atomicity || defaults.atomicity || 'none',
      range: supplied.range || shorthand.range || null,
      cursor: supplied.cursor || shorthand.cursor || null,
      checksum: supplied.checksum || shorthand.checksum || null,
      sizeLimit: supplied.sizeLimit ?? shorthand.sizeLimit ?? defaults.sizeLimit ?? null,
      conditional: supplied.conditional || shorthand.conditional || null,
      notes: supplied.notes || shorthand.notes || null,
    });
  }
  return Object.freeze(output);
}

function descriptorShorthand(details, capability) {
  const atomicity = typeof details.atomicity === 'string'
    ? details.atomicity
    : details.atomicity?.[capability]
      ?? details.atomicity?.[capability.split('.').at(-1)]
      ?? null;
  const consistency = typeof details.consistency === 'string'
    ? details.consistency
    : details.consistency?.[capability] ?? null;
  const range = capability === StorageCapability.RANGE_READ ? details.range || null : null;
  const cursor = capability === StorageCapability.LIST
    ? (details.cursor?.list ?? details.cursor ?? null)
    : null;
  const conditional = capability === StorageCapability.CONDITIONAL_READ
    || capability === StorageCapability.CONDITIONAL_WRITE
    ? details.conditional || null
    : null;
  const multipart = capability === StorageCapability.MULTIPART
    || MULTIPART_CHILDREN.includes(capability)
    ? details.multipart || null
    : null;
  return {
    implementation: details.implementation || null,
    consistency,
    atomicity,
    range,
    cursor,
    checksum: details.checksum || null,
    sizeLimit: details.sizeLimit ?? null,
    conditional,
    notes: details.notes || multipart?.notes || null,
  };
}

export function capabilitySnapshot(driver) {
  const capabilities = [...normalizeCapabilities(driver?.capabilities || [])].sort();
  const details = driver?.capabilityDetails || normalizeCapabilityDetails(capabilities);
  return Object.freeze({
    contractVersion: driver?.capabilityContractVersion || DRIVER_CAPABILITY_CONTRACT_VERSION,
    driver: driver?.name || driver?.constructor?.name || 'UnknownDriver',
    readOnly: driver?.readOnly === true,
    capabilities: Object.freeze(capabilities),
    details,
  });
}

export function driverSupports(driver, capability) {
  const normalized = normalizeCapability(capability);
  if (!normalized) return true;
  if (!driver) return false;
  if (typeof driver.supports === 'function') return driver.supports(normalized);
  return normalizeCapabilities(driver.capabilities || []).has(normalized);
}

export function assertDriverCapability(driver, capability, context = {}) {
  const normalized = normalizeCapability(capability);
  if (!normalized) return true;
  if (driver?.readOnly === true && isMutationCapability(normalized)) {
    throw readOnly(`${driver.name || driver.constructor?.name || 'Filesystem'} mount is read-only`, {
      capability: normalized,
      mount: context.mount || null,
      driver: driver.name || driver.constructor?.name || null,
    });
  }
  if (!driverSupports(driver, normalized)) {
    throw new RNFSCapabilityError(
      `Filesystem driver '${driver?.name || driver?.constructor?.name || 'unknown'}' does not support '${normalized}'.`,
      {
        details: {
          capability: normalized,
          mount: context.mount || null,
          driver: driver?.name || driver?.constructor?.name || null,
          supported: [...normalizeCapabilities(driver?.capabilities || [])].sort(),
        },
      },
    );
  }
  return true;
}

export function isMutationCapability(capability) {
  const normalized = normalizeCapability(capability);
  return MUTATION_CAPABILITIES.has(normalized);
}

const MUTATION_CAPABILITIES = new Set([
  StorageCapability.WRITE,
  StorageCapability.APPEND,
  StorageCapability.REMOVE,
  StorageCapability.MKDIR,
  StorageCapability.COPY,
  StorageCapability.MOVE,
  StorageCapability.MULTIPART,
  ...MULTIPART_CHILDREN,
  StorageCapability.CONDITIONAL_WRITE,
  StorageCapability.NATIVE_ACL,
]);

export const DRIVER_CAPABILITY_CONTRACT_VERSION = 1;
```

## Change 6: `src/fs/src/fs/contracts/index.js`

**File**: `src/fs/src/fs/contracts/index.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

export * from './capabilities.js';
```

## Change 7: `src/fs/src/fs/drivers/AzureBlobDriver.js`

**File**: `src/fs/src/fs/drivers/AzureBlobDriver.js`

**Anchor**: Locate this exact line or block:

```js
'use strict';

import crypto from 'node:crypto';
import { Readable } from 'node:stream';
import { BaseDriver } from './BaseDriver.js';
import { HttpClient } from '../http/HttpClient.js';
import { normalizeObjectKey } from '../utils/path.js';
import { drainStream } from '../utils/stream.js';
import { parseObjectListXml, escapeXml } from '../utils/xml.js';
import { notFound, readOnly, badRequest } from '../errors.js';

function isoNoMs(date) { return date.toISOString().replace(/\.\d{3}Z$/, 'Z'); }
function addMinutes(date, minutes) { return new Date(date.getTime() + minutes * 60_000); }
function encodePathPart(key) { return normalizeObjectKey(key).split('/').map(encodeURIComponent).join('/'); }
function blockId(uploadId, partNumber) { return Buffer.from(`${uploadId}:${String(partNumber).padStart(6, '0')}`).toString('base64'); }

export class AzureBlobDriver extends BaseDriver {
  constructor(options = {}) {
    super({ ...options, capabilities: ['read', 'write', 'remove', 'stat', 'exists', 'list', 'presign', 'multipart'] });
    if (!options.account || !options.container || !options.accountKey) throw new Error('[RNFS:AzureBlobDriver] account, container, and accountKey are required');
    this.account = options.account;
    this.container = options.container;
    this.accountKey = options.accountKey;
    this.endpoint = options.endpoint || `${this.account}.blob.core.windows.net`;
    this.apiVersion = options.apiVersion || '2023-11-03';
    this.readOnly = options.readOnly === true;
    this.http = options.http || new HttpClient(options.http || {});
  }

  _path(key = '') {
    const clean = encodePathPart(key);
    return `/${encodeURIComponent(this.container)}${clean ? '/' + clean : ''}`;
  }

  _canonicalizedResource(pathname, params = {}) {
    const lines = [`/${this.account}${pathname}`];
    for (const k of Object.keys(params).sort()) lines.push(`${k.toLowerCase()}:${params[k]}`);
    return lines.join('\n');
  }

  _sas({ permissions = 'r', key = '', minutes = 15, resource = 'b', extra = {} } = {}) {
    const now = new Date();
    const starts = isoNoMs(addMinutes(now, -5));
    const expires = isoNoMs(addMinutes(now, minutes));
    const protocol = 'https';
    const version = this.apiVersion;
    const canonicalizedResource = `/blob/${this.account}/${this.container}${key ? '/' + normalizeObjectKey(key) : ''}`;
    const stringToSign = [
      permissions,
      starts,
      expires,
      canonicalizedResource,
      '',
      '',
      protocol,
      version,
      resource,
      '', '', '', '', '', '', '',
    ].join('\n');
    const sig = crypto.createHmac('sha256', Buffer.from(this.accountKey, 'base64')).update(stringToSign, 'utf8').digest('base64');
    const q = new URLSearchParams({ sv: version, spr: protocol, st: starts, se: expires, sr: resource, sp: permissions, sig, ...extra });
    return q;
  }

  presign({ method = 'GET', key = '', expiresIn = 900, permissions = undefined, query = {} } = {}) {
    const perms = permissions || (method === 'PUT' ? 'cw' : method === 'DELETE' ? 'd' : 'r');
    const q = this._sas({ permissions: perms, key, minutes: Math.ceil(Number(expiresIn || 900) / 60), resource: key ? 'b' : 'c', extra: query });
    return { url: `https://${this.endpoint}${this._path(key)}?${q.toString()}` };
  }

  async read({ key, range = null, signal = undefined } = {}) {
    const { url } = this.presign({ method: 'GET', key, permissions: 'r' });
    const headers = { 'x-ms-version': this.apiVersion };
    if (range) headers.range = range;
    const { res } = await this.http.request({ url, method: 'GET', headers, signal, expect: { ok: [200, 206] } });
    return res;
  }

  async write({ key, stream, contentType = 'application/octet-stream', signal = undefined } = {}) {
    if (this.readOnly) throw readOnly('Azure Blob mount is read-only');
    const { url } = this.presign({ method: 'PUT', key, permissions: 'cw' });
    const { res, headers } = await this.http.request({ url, method: 'PUT', headers: { 'x-ms-version': this.apiVersion, 'x-ms-blob-type': 'BlockBlob', 'content-type': contentType }, body: stream, signal, expect: { ok: [201] } });
    await drainStream(res, 0);
    return { ok: 1, etag: String(headers.etag || '').replace(/^"|"$/g, '') || null };
  }

  async remove({ key, signal = undefined } = {}) {
    if (this.readOnly) throw readOnly('Azure Blob mount is read-only');
    const { url } = this.presign({ method: 'DELETE', key, permissions: 'd' });
    const { res } = await this.http.request({ url, method: 'DELETE', headers: { 'x-ms-version': this.apiVersion }, signal, expect: { ok: [202, 204] } });
    await drainStream(res, 0);
    return { ok: 1 };
  }

  async stat({ key, signal = undefined } = {}) {
    const { url } = this.presign({ method: 'HEAD', key, permissions: 'r' });
    try {
      const { headers: h } = await this.http.request({ url, method: 'HEAD', headers: { 'x-ms-version': this.apiVersion }, signal, expect: { ok: [200] } });
      return { type: 'file', size: Number(h['content-length'] || 0), contentType: h['content-type'] || null, etag: String(h.etag || '').replace(/^"|"$/g, '') || null, lastModified: h['last-modified'] || null };
    } catch (err) {
      if (err?.status === 404 || err?.details?.statusCode === 404) throw notFound('Azure blob not found', { key });
      throw err;
    }
  }

  async exists({ key, signal = undefined } = {}) {
    try { await this.stat({ key, signal }); return true; } catch (err) { if (err?.code === 'RNFS_NOT_FOUND' || err?.status === 404) return false; throw err; }
  }

  async list({ prefix = '', delimiter = '/', limit = 5000, cursor = null, signal = undefined } = {}) {
    const query = { restype: 'container', comp: 'list', 'maxresults': String(Math.max(1, Math.min(5000, Number(limit) || 5000))) };
    if (prefix) query.prefix = normalizeObjectKey(prefix);
    if (delimiter) query.delimiter = delimiter;
    if (cursor) query.marker = String(cursor);
    const q = this._sas({ permissions: 'rl', key: '', resource: 'c', extra: query });
    const url = `https://${this.endpoint}/${encodeURIComponent(this.container)}?${q.toString()}`;
    const { res } = await this.http.request({ url, method: 'GET', headers: { 'x-ms-version': this.apiVersion }, signal, expect: { ok: [200] } });
    const xml = (await drainStream(res, 2 * 1024 * 1024)).toString('utf8');
    return parseObjectListXml(xml);
  }

  async createMultipart({ key } = {}) {
    if (this.readOnly) throw readOnly('Azure Blob mount is read-only');
    return { key: normalizeObjectKey(key), uploadId: crypto.randomUUID(), driver: 'azure-block-blob' };
  }

  async uploadPart({ key, uploadId, partNumber, stream, signal = undefined } = {}) {
    if (this.readOnly) throw readOnly('Azure Blob mount is read-only');
    const n = Number(partNumber);
    if (!Number.isInteger(n) || n < 1 || n > 50000) throw badRequest('Azure block partNumber must be between 1 and 50000');
    const id = blockId(uploadId, n);
    const { url } = this.presign({ method: 'PUT', key, permissions: 'cw', query: { comp: 'block', blockid: id } });
    const { res, headers } = await this.http.request({ url, method: 'PUT', headers: { 'x-ms-version': this.apiVersion }, body: stream, signal, expect: { ok: [201] } });
    await drainStream(res, 0);
    return { partNumber: n, blockId: id, etag: String(headers.etag || '').replace(/^"|"$/g, '') || null };
  }

  async completeMultipart({ key, parts, signal = undefined } = {}) {
    if (this.readOnly) throw readOnly('Azure Blob mount is read-only');
    const body = `<?xml version="1.0" encoding="utf-8"?><BlockList>${parts.slice().sort((a, b) => a.partNumber - b.partNumber).map((p) => `<Latest>${escapeXml(p.blockId)}</Latest>`).join('')}</BlockList>`;
    const { url } = this.presign({ method: 'PUT', key, permissions: 'cw', query: { comp: 'blocklist' } });
    const { res, headers } = await this.http.request({ url, method: 'PUT', headers: { 'x-ms-version': this.apiVersion, 'content-type': 'application/xml' }, body: Readable.from([body]), signal, expect: { ok: [201] } });
    await drainStream(res, 0);
    return { ok: 1, etag: String(headers.etag || '').replace(/^"|"$/g, '') || null };
  }

  async abortMultipart() {
    // Azure uncommitted blocks expire automatically. Keeping a real method lets RNFS cleanup workflows stay uniform.
    return { ok: 1, note: 'Azure uncommitted blocks expire automatically' };
  }
}
```

**Action**: Replace it with:

**Payload**:

```js
'use strict';

import crypto from 'node:crypto';
import { Readable } from 'node:stream';
import { BaseDriver } from './BaseDriver.js';
import { HttpClient } from '../http/HttpClient.js';
import { normalizeObjectKey } from '../utils/path.js';
import { drainStream } from '../utils/stream.js';
import { parseObjectListXml, escapeXml } from '../utils/xml.js';
import { notFound, readOnly, badRequest } from '../errors.js';

function isoNoMs(date) { return date.toISOString().replace(/\.\d{3}Z$/, 'Z'); }
function addMinutes(date, minutes) { return new Date(date.getTime() + minutes * 60_000); }
function encodePathPart(key) { return normalizeObjectKey(key).split('/').map(encodeURIComponent).join('/'); }
function blockId(uploadId, partNumber) {
  return Buffer.from(`${uploadId}:${String(partNumber).padStart(6, '0')}`, 'utf8').toString('base64');
}
function normalizeEtag(value) { return String(value || '').replace(/^"|"$/g, '') || null; }

export class AzureBlobDriver extends BaseDriver {
  constructor(options = {}) {
    super({
      ...options,
      name: options.name || 'azure-blob',
      capabilities: [
        'read', 'range.read', 'write', 'remove', 'stat', 'exists', 'list',
        'presign', 'conditional.write', 'multipart.create',
        'multipart.uploadPart', 'multipart.complete', 'multipart.abort',
        'versioning.provider',
      ],
      capabilityDetails: {
        implementation: 'azure-blob-rest',
        consistency: 'provider-defined-strong',
        atomicity: { write: 'single-blob-provider-atomic', move: 'unsupported' },
        range: { read: true, suffix: true },
        cursor: { list: 'marker' },
        checksum: { etagIsContentHash: false },
        conditional: { ifMatch: true, ifNoneMatch: true, versionId: true },
        multipart: { kind: 'azure-uncommitted-blocks', maximumParts: 50_000 },
      },
    });
    if (!options.account || !options.container || !options.accountKey) {
      throw new Error('[RNFS:AzureBlobDriver] account, container, and accountKey are required');
    }
    this.account = String(options.account);
    this.container = String(options.container);
    this.accountKey = String(options.accountKey);
    this.endpoint = String(options.endpoint || `${this.account}.blob.core.windows.net`);
    this.apiVersion = String(options.apiVersion || '2023-11-03');
    this.readOnly = options.readOnly === true;
    this._ownsHttp = !options.http || typeof options.http.request !== 'function';
    this.http = this._ownsHttp
      ? new HttpClient({ ...(options.http || {}), network: options.network || options.http?.network })
      : options.http;
  }

  _path(key = '') {
    const clean = encodePathPart(key);
    return `/${encodeURIComponent(this.container)}${clean ? `/${clean}` : ''}`;
  }

  _sas({ permissions = 'r', key = '', minutes = 15, resource = 'b', extra = {} } = {}) {
    const now = new Date();
    const starts = isoNoMs(addMinutes(now, -5));
    const expires = isoNoMs(addMinutes(now, Math.max(1, minutes)));
    const protocol = 'https';
    const canonicalizedResource = `/blob/${this.account}/${this.container}${key ? `/${normalizeObjectKey(key)}` : ''}`;
    const stringToSign = [
      permissions, starts, expires, canonicalizedResource,
      '', '', protocol, this.apiVersion, resource,
      '', '', '', '', '', '', '',
    ].join('\n');
    const signature = crypto
      .createHmac('sha256', Buffer.from(this.accountKey, 'base64'))
      .update(stringToSign, 'utf8')
      .digest('base64');
    return new URLSearchParams({
      sv: this.apiVersion,
      spr: protocol,
      st: starts,
      se: expires,
      sr: resource,
      sp: permissions,
      sig: signature,
      ...extra,
    });
  }

  presign({ method = 'GET', key = '', expiresIn = 900, permissions = undefined, query = {} } = {}) {
    const normalizedMethod = String(method).toUpperCase();
    const value = permissions || (normalizedMethod === 'PUT' ? 'cw' : normalizedMethod === 'DELETE' ? 'd' : 'r');
    const params = this._sas({
      permissions: value,
      key,
      minutes: Math.ceil(Number(expiresIn || 900) / 60),
      resource: key ? 'b' : 'c',
      extra: query,
    });
    return { url: `https://${this.endpoint}${this._path(key)}?${params.toString()}` };
  }

  async read(input = {}) {
    const { url } = this.presign({ method: 'GET', key: input.key, permissions: 'r' });
    const headers = { 'x-ms-version': this.apiVersion };
    if (input.range) headers.range = input.range;
    if (input.versionId) headers['x-ms-version-id'] = String(input.versionId);
    const { res } = await this.http.request({
      url, method: 'GET', headers, signal: input.signal, operation: input.operation,
      expect: { ok: [200, 206] },
    });
    return res;
  }

  async write(input = {}) {
    if (this.readOnly) throw readOnly('Azure Blob mount is read-only');
    const { url } = this.presign({ method: 'PUT', key: input.key, permissions: 'cw' });
    const headers = {
      'x-ms-version': this.apiVersion,
      'x-ms-blob-type': 'BlockBlob',
      'content-type': input.contentType || 'application/octet-stream',
    };
    if (Number.isSafeInteger(Number(input.contentLength)) && Number(input.contentLength) >= 0) {
      headers['content-length'] = String(Number(input.contentLength));
    }
    if (input.ifMatch != null) headers['if-match'] = String(input.ifMatch);
    if (input.ifNoneMatch != null) headers['if-none-match'] = String(input.ifNoneMatch);
    const response = await this.http.request({
      url, method: 'PUT', headers, body: input.stream,
      signal: input.signal, operation: input.operation,
      idempotent: input.idempotent === true || input.ifNoneMatch === '*' || input.idempotencyKey != null,
      idempotencyKey: input.idempotencyKey,
      expect: { ok: [201] },
    });
    await drainStream(response.res, 0);
    return {
      ok: 1,
      etag: normalizeEtag(response.headers.etag),
      versionId: response.headers['x-ms-version-id'] || null,
      requestId: response.headers['x-ms-request-id'] || null,
    };
  }

  async remove(input = {}) {
    if (this.readOnly) throw readOnly('Azure Blob mount is read-only');
    const { url } = this.presign({ method: 'DELETE', key: input.key, permissions: 'd' });
    const headers = { 'x-ms-version': this.apiVersion };
    if (input.ifMatch != null) headers['if-match'] = String(input.ifMatch);
    if (input.versionId) headers['x-ms-version-id'] = String(input.versionId);
    const response = await this.http.request({
      url, method: 'DELETE', headers,
      signal: input.signal, operation: input.operation,
      idempotent: true,
      expect: { ok: [202, 204] },
    });
    await drainStream(response.res, 0);
    return { ok: 1, requestId: response.headers['x-ms-request-id'] || null };
  }

  async stat(input = {}) {
    const { url } = this.presign({ method: 'HEAD', key: input.key, permissions: 'r' });
    const headers = { 'x-ms-version': this.apiVersion };
    if (input.versionId) headers['x-ms-version-id'] = String(input.versionId);
    try {
      const response = await this.http.request({
        url, method: 'HEAD', headers,
        signal: input.signal, operation: input.operation,
        expect: { ok: [200] },
      });
      const values = response.headers;
      return {
        type: 'file',
        size: Number(values['content-length'] || 0),
        contentType: values['content-type'] || null,
        etag: normalizeEtag(values.etag),
        lastModified: values['last-modified'] || null,
        versionId: values['x-ms-version-id'] || null,
        creationTime: values['x-ms-creation-time'] || null,
      };
    } catch (error) {
      if (error?.status === 404 || error?.details?.statusCode === 404) {
        throw notFound('Azure blob not found', { key: input.key });
      }
      throw error;
    }
  }

  async exists(input = {}) {
    try { await this.stat(input); return true; }
    catch (error) {
      if (error?.code === 'RNFS_NOT_FOUND' || error?.status === 404) return false;
      throw error;
    }
  }

  async list(input = {}) {
    const limit = Math.max(1, Math.min(5_000, Number(input.limit) || 5_000));
    const query = { restype: 'container', comp: 'list', maxresults: String(limit) };
    if (input.prefix) query.prefix = normalizeObjectKey(input.prefix);
    if (input.delimiter) query.delimiter = input.delimiter;
    if (input.cursor) query.marker = String(input.cursor);
    const params = this._sas({ permissions: 'rl', key: '', resource: 'c', extra: query });
    const url = `https://${this.endpoint}/${encodeURIComponent(this.container)}?${params.toString()}`;
    const { res } = await this.http.request({
      url, method: 'GET', headers: { 'x-ms-version': this.apiVersion },
      signal: input.signal, operation: input.operation,
      expect: { ok: [200] },
    });
    const maxXmlBytes = Number(input.maxXmlBytes) || 2 * 1024 * 1024;
    const xml = (await drainStream(res, maxXmlBytes)).toString('utf8');
    return parseObjectListXml(xml, { maxBytes: maxXmlBytes, maxItems: limit + 1 });
  }

  async createMultipart(input = {}) {
    if (this.readOnly) throw readOnly('Azure Blob mount is read-only');
    return {
      key: normalizeObjectKey(input.key),
      uploadId: input.uploadId || crypto.randomUUID(),
      driver: 'azure-block-blob',
      resumable: true,
    };
  }

  async uploadPart(input = {}) {
    if (this.readOnly) throw readOnly('Azure Blob mount is read-only');
    const partNumber = Number(input.partNumber);
    if (!Number.isInteger(partNumber) || partNumber < 1 || partNumber > 50_000) {
      throw badRequest('Azure block partNumber must be between 1 and 50000');
    }
    if (!input.uploadId) throw badRequest('Azure multipart uploadId is required');
    const id = blockId(input.uploadId, partNumber);
    const { url } = this.presign({
      method: 'PUT', key: input.key, permissions: 'cw',
      query: { comp: 'block', blockid: id },
    });
    const headers = { 'x-ms-version': this.apiVersion };
    if (Number.isSafeInteger(Number(input.contentLength)) && Number(input.contentLength) >= 0) {
      headers['content-length'] = String(Number(input.contentLength));
    }
    const response = await this.http.request({
      url, method: 'PUT', headers, body: input.stream,
      signal: input.signal, operation: input.operation,
      idempotent: true,
      expect: { ok: [201] },
    });
    await drainStream(response.res, 0);
    return {
      partNumber,
      blockId: id,
      etag: normalizeEtag(response.headers.etag),
      requestId: response.headers['x-ms-request-id'] || null,
    };
  }

  async completeMultipart(input = {}) {
    if (this.readOnly) throw readOnly('Azure Blob mount is read-only');
    if (!Array.isArray(input.parts) || input.parts.length === 0 || input.parts.length > 50_000) {
      throw badRequest('Azure multipart completion requires 1..50000 parts');
    }
    const ordered = input.parts.slice().sort((left, right) => left.partNumber - right.partNumber);
    const seen = new Set();
    for (const part of ordered) {
      if (!Number.isInteger(Number(part.partNumber)) || !part.blockId || seen.has(Number(part.partNumber))) {
        throw badRequest('Azure multipart completion contains an invalid or duplicate part');
      }
      seen.add(Number(part.partNumber));
    }
    const body = `<?xml version="1.0" encoding="utf-8"?><BlockList>${ordered
      .map((part) => `<Latest>${escapeXml(part.blockId)}</Latest>`)
      .join('')}</BlockList>`;
    const { url } = this.presign({
      method: 'PUT', key: input.key, permissions: 'cw', query: { comp: 'blocklist' },
    });
    const response = await this.http.request({
      url,
      method: 'PUT',
      headers: {
        'x-ms-version': this.apiVersion,
        'content-type': 'application/xml',
        'content-length': String(Buffer.byteLength(body)),
      },
      body: Readable.from([body]),
      signal: input.signal,
      operation: input.operation,
      idempotent: true,
      expect: { ok: [201] },
    });
    await drainStream(response.res, 0);
    return {
      ok: 1,
      etag: normalizeEtag(response.headers.etag),
      versionId: response.headers['x-ms-version-id'] || null,
    };
  }

  async abortMultipart() {
    // Azure has no explicit abort for uncommitted blocks. They remain invisible
    // and are garbage-collected by the provider. The result states that exact
    // guarantee rather than pretending a remote delete occurred.
    return {
      ok: 1,
      aborted: false,
      cleanup: 'provider-expiration',
      note: 'Azure uncommitted blocks expire automatically',
    };
  }

  async close() {
    if (this._ownsHttp) await this.http.close?.();
    this.accountKey = '';
    await super.close();
  }
}

export default AzureBlobDriver;
```

## Change 8: `src/fs/src/fs/drivers/BaseDriver.js`

**File**: `src/fs/src/fs/drivers/BaseDriver.js`

**Anchor**: Locate this exact line or block:

```js
'use strict';

import { notImplemented } from '../errors.js';

export class BaseDriver {
  constructor(options = {}) {
    this.options = options;
    this.name = options.name || this.constructor.name;
    this.readOnly = options.readOnly === true;
    this.capabilities = new Set(options.capabilities || []);
  }

  async boot() {}
  async close() {}

  supports(capability) {
    return this.capabilities.has(capability);
  }

  async read() { throw notImplemented(`${this.name}.read is not implemented`); }
  async write() { throw notImplemented(`${this.name}.write is not implemented`); }
  async append() { throw notImplemented(`${this.name}.append is not implemented`); }
  async remove() { throw notImplemented(`${this.name}.remove is not implemented`); }
  async mkdir() { throw notImplemented(`${this.name}.mkdir is not implemented`); }
  async stat() { throw notImplemented(`${this.name}.stat is not implemented`); }
  async exists() { throw notImplemented(`${this.name}.exists is not implemented`); }
  async list() { throw notImplemented(`${this.name}.list is not implemented`); }
  async presign() { throw notImplemented(`${this.name}.presign is not implemented`); }
  async copy() { throw notImplemented(`${this.name}.copy is not implemented`); }
  async move() { throw notImplemented(`${this.name}.move is not implemented`); }
  async createMultipart() { throw notImplemented(`${this.name}.createMultipart is not implemented`); }
  async uploadPart() { throw notImplemented(`${this.name}.uploadPart is not implemented`); }
  async completeMultipart() { throw notImplemented(`${this.name}.completeMultipart is not implemented`); }
  async abortMultipart() { throw notImplemented(`${this.name}.abortMultipart is not implemented`); }
}
```

**Action**: Replace it with:

**Payload**:

```js
'use strict';

import { notImplemented } from '../errors.js';
import {
  DRIVER_CAPABILITY_CONTRACT_VERSION,
  ReadonlyCapabilitySet,
  capabilitySnapshot,
  normalizeCapability,
  normalizeCapabilityDetails,
} from '../contracts/capabilities.js';

export class BaseDriver {
  constructor(options = {}) {
    this.options = options;
    this.name = options.name || this.constructor.name;
    this.readOnly = options.readOnly === true;
    this.capabilities = new ReadonlyCapabilitySet(options.capabilities || []);
    this.capabilityDetails = normalizeCapabilityDetails(
      this.capabilities,
      options.capabilityDetails || {},
      options.capabilityDefaults || {},
    );
    this.capabilityContractVersion = DRIVER_CAPABILITY_CONTRACT_VERSION;
    this._booted = false;
    this._closed = false;
  }

  async boot() { this._booted = true; this._closed = false; return this; }
  async close() { this._closed = true; this._booted = false; }
  supports(capability) { return this.capabilities.has(normalizeCapability(capability)); }
  describe() { return capabilitySnapshot(this); }
  async healthCheck() {
    return {
      ok: !this._closed,
      state: this._closed ? 'closed' : (this.readOnly ? 'read-only' : 'ready'),
      driver: this.name,
      readOnly: this.readOnly,
    };
  }

  async read() { throw notImplemented(`${this.name}.read is not implemented`); }
  async write() { throw notImplemented(`${this.name}.write is not implemented`); }
  async append() { throw notImplemented(`${this.name}.append is not implemented`); }
  async remove() { throw notImplemented(`${this.name}.remove is not implemented`); }
  async mkdir() { throw notImplemented(`${this.name}.mkdir is not implemented`); }
  async stat() { throw notImplemented(`${this.name}.stat is not implemented`); }
  async exists() { throw notImplemented(`${this.name}.exists is not implemented`); }
  async list() { throw notImplemented(`${this.name}.list is not implemented`); }
  async presign() { throw notImplemented(`${this.name}.presign is not implemented`); }
  async copy() { throw notImplemented(`${this.name}.copy is not implemented`); }
  async move() { throw notImplemented(`${this.name}.move is not implemented`); }
  async createMultipart() { throw notImplemented(`${this.name}.createMultipart is not implemented`); }
  async uploadPart() { throw notImplemented(`${this.name}.uploadPart is not implemented`); }
  async completeMultipart() { throw notImplemented(`${this.name}.completeMultipart is not implemented`); }
  async abortMultipart() { throw notImplemented(`${this.name}.abortMultipart is not implemented`); }
}

export default BaseDriver;
```

## Change 9: `src/fs/src/fs/drivers/GCSDriver.js`

**File**: `src/fs/src/fs/drivers/GCSDriver.js`

**Anchor**: Locate this exact line or block:

```js
'use strict';

import crypto from 'node:crypto';
import { BaseDriver } from './BaseDriver.js';
import { HttpClient } from '../http/HttpClient.js';
import { normalizeObjectKey } from '../utils/path.js';
import { drainStream } from '../utils/stream.js';
import { parseObjectListXml } from '../utils/xml.js';
import { notFound, readOnly } from '../errors.js';

function pct(s) { return encodeURIComponent(String(s)).replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase()); }
function gcsDate(date = new Date()) { return date.toISOString().replace(/[:-]|\.\d{3}/g, ''); }
function dateStamp(date = new Date()) { return date.toISOString().slice(0, 10).replace(/-/g, ''); }
function sha256Hex(input) { return crypto.createHash('sha256').update(input).digest('hex'); }
function canonicalQuery(params) {
  const entries = [];
  for (const [k, v] of params.entries()) entries.push([pct(k), pct(v)]);
  entries.sort((a, b) => a[0] === b[0] ? a[1].localeCompare(b[1]) : a[0].localeCompare(b[0]));
  return entries.map(([k, v]) => `${k}=${v}`).join('&');
}

export class GCSDriver extends BaseDriver {
  constructor(options = {}) {
    super({ ...options, capabilities: ['read', 'write', 'remove', 'stat', 'exists', 'list', 'presign'] });
    if (!options.bucket || !options.clientEmail || !options.privateKey) throw new Error('[RNFS:GCSDriver] bucket, clientEmail, and privateKey are required');
    this.bucket = options.bucket;
    this.clientEmail = options.clientEmail;
    this.privateKey = String(options.privateKey).replace(/\\n/g, '\n');
    this.endpoint = options.endpoint || 'storage.googleapis.com';
    this.readOnly = options.readOnly === true;
    this.http = options.http || new HttpClient(options.http || {});
  }

  _uri(key = '') {
    const clean = normalizeObjectKey(key);
    return `/${pct(this.bucket)}${clean ? '/' + clean.split('/').map(pct).join('/') : ''}`;
  }

  _url(uri, q) {
    const qs = q.toString();
    return `https://${this.endpoint}${uri}${qs ? '?' + qs : ''}`;
  }

  presign({ method = 'GET', key = '', expiresIn = 900, headers = {}, query = {} } = {}) {
    const now = new Date();
    const date = dateStamp(now);
    const ts = gcsDate(now);
    const uri = this._uri(key);
    const q = new URLSearchParams(query);
    const scope = `${date}/auto/storage/goog4_request`;
    q.set('X-Goog-Algorithm', 'GOOG4-RSA-SHA256');
    q.set('X-Goog-Credential', `${this.clientEmail}/${scope}`);
    q.set('X-Goog-Date', ts);
    q.set('X-Goog-Expires', String(Math.max(1, Math.min(604800, Number(expiresIn) || 900))));
    q.set('X-Goog-SignedHeaders', 'host');
    const canonicalRequest = [method, uri, canonicalQuery(q), `host:${this.endpoint}\n`, 'host', 'UNSIGNED-PAYLOAD'].join('\n');
    const stringToSign = ['GOOG4-RSA-SHA256', ts, scope, sha256Hex(canonicalRequest)].join('\n');
    const signature = crypto.createSign('RSA-SHA256').update(stringToSign).sign(this.privateKey).toString('hex');
    q.set('X-Goog-Signature', signature);
    return { url: this._url(uri, q), headers };
  }

  async read({ key, range = null, signal = undefined } = {}) {
    const { url, headers } = this.presign({ method: 'GET', key });
    if (range) headers.range = range;
    const { res } = await this.http.request({ url, method: 'GET', headers, signal, expect: { ok: [200, 206] } });
    return res;
  }

  async write({ key, stream, contentType = 'application/octet-stream', signal = undefined } = {}) {
    if (this.readOnly) throw readOnly('GCS mount is read-only');
    const { url, headers } = this.presign({ method: 'PUT', key, headers: { 'content-type': contentType } });
    headers['content-type'] = contentType;
    const { res, headers: h } = await this.http.request({ url, method: 'PUT', headers, body: stream, signal, expect: { ok: [200, 201] } });
    await drainStream(res, 0);
    return { ok: 1, etag: String(h.etag || '').replace(/^"|"$/g, '') || null };
  }

  async remove({ key, signal = undefined } = {}) {
    if (this.readOnly) throw readOnly('GCS mount is read-only');
    const { url, headers } = this.presign({ method: 'DELETE', key });
    const { res } = await this.http.request({ url, method: 'DELETE', headers, signal, expect: { ok: [200, 202, 204] } });
    await drainStream(res, 0);
    return { ok: 1 };
  }

  async stat({ key, signal = undefined } = {}) {
    const { url, headers } = this.presign({ method: 'HEAD', key });
    try {
      const { headers: h } = await this.http.request({ url, method: 'HEAD', headers, signal, expect: { ok: [200] } });
      return { type: 'file', size: Number(h['content-length'] || 0), contentType: h['content-type'] || null, etag: String(h.etag || '').replace(/^"|"$/g, '') || null, lastModified: h['last-modified'] || null };
    } catch (err) {
      if (err?.status === 404 || err?.details?.statusCode === 404) throw notFound('GCS object not found', { key });
      throw err;
    }
  }

  async exists({ key, signal = undefined } = {}) {
    try { await this.stat({ key, signal }); return true; } catch (err) { if (err?.code === 'RNFS_NOT_FOUND' || err?.status === 404) return false; throw err; }
  }

  async list({ prefix = '', delimiter = '/', limit = 1000, cursor = null, signal = undefined } = {}) {
    const query = { 'max-keys': String(Math.max(1, Math.min(1000, Number(limit) || 1000))) };
    if (prefix) query.prefix = normalizeObjectKey(prefix);
    if (delimiter) query.delimiter = delimiter;
    if (cursor) query.marker = String(cursor);
    const { url, headers } = this.presign({ method: 'GET', key: '', query });
    const { res } = await this.http.request({ url, method: 'GET', headers, signal, expect: { ok: [200] } });
    const xml = (await drainStream(res, 2 * 1024 * 1024)).toString('utf8');
    return parseObjectListXml(xml);
  }
}
```

**Action**: Replace it with:

**Payload**:

```js
'use strict';

import crypto from 'node:crypto';
import { BaseDriver } from './BaseDriver.js';
import { HttpClient } from '../http/HttpClient.js';
import { normalizeObjectKey } from '../utils/path.js';
import { drainStream } from '../utils/stream.js';
import { parseObjectListXml } from '../utils/xml.js';
import { notFound, readOnly } from '../errors.js';

function pct(value) {
  return encodeURIComponent(String(value)).replace(/[!'()*]/g, (character) =>
    `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}
function gcsDate(date = new Date()) { return date.toISOString().replace(/[:-]|\.\d{3}/g, ''); }
function dateStamp(date = new Date()) { return date.toISOString().slice(0, 10).replace(/-/g, ''); }
function sha256Hex(input) { return crypto.createHash('sha256').update(input).digest('hex'); }
function canonicalQuery(params) {
  const entries = [];
  for (const [key, value] of params.entries()) entries.push([pct(key), pct(value)]);
  entries.sort((left, right) => left[0] === right[0]
    ? left[1].localeCompare(right[1])
    : left[0].localeCompare(right[0]));
  return entries.map(([key, value]) => `${key}=${value}`).join('&');
}
function normalizeEtag(value) { return String(value || '').replace(/^"|"$/g, '') || null; }
function asyncRsaSign(data, privateKey) {
  return new Promise((resolve, reject) => {
    crypto.sign('RSA-SHA256', Buffer.from(data, 'utf8'), privateKey, (error, signature) => {
      if (error) reject(error);
      else resolve(signature.toString('hex'));
    });
  });
}

export class GCSDriver extends BaseDriver {
  constructor(options = {}) {
    super({
      ...options,
      name: options.name || 'gcs',
      capabilities: [
        'read', 'range.read', 'write', 'remove', 'stat', 'exists', 'list',
        'presign', 'conditional.write', 'versioning.provider',
      ],
      capabilityDetails: {
        implementation: 'google-cloud-storage-xml-api',
        consistency: 'provider-defined-strong',
        atomicity: { write: 'single-object-provider-atomic', move: 'unsupported' },
        range: { read: true, suffix: true },
        cursor: { list: 'marker' },
        checksum: { etagIsContentHash: false },
        conditional: { ifMatch: true, ifNoneMatch: true, generation: true },
      },
    });
    if (!options.bucket || !options.clientEmail || !options.privateKey) {
      throw new Error('[RNFS:GCSDriver] bucket, clientEmail, and privateKey are required');
    }
    this.bucket = String(options.bucket);
    this.clientEmail = String(options.clientEmail);
    this.privateKey = String(options.privateKey).replace(/\\n/g, '\n');
    this.endpoint = String(options.endpoint || 'storage.googleapis.com');
    this.readOnly = options.readOnly === true;
    this._ownsHttp = !options.http || typeof options.http.request !== 'function';
    this.http = this._ownsHttp
      ? new HttpClient({ ...(options.http || {}), network: options.network || options.http?.network })
      : options.http;
  }

  _uri(key = '') {
    const clean = normalizeObjectKey(key);
    return `/${pct(this.bucket)}${clean ? `/${clean.split('/').map(pct).join('/')}` : ''}`;
  }

  _url(uri, query) {
    const serialized = query.toString();
    return `https://${this.endpoint}${uri}${serialized ? `?${serialized}` : ''}`;
  }

  _signingInput({ method = 'GET', key = '', expiresIn = 900, headers = {}, query = {} } = {}) {
    const now = new Date();
    const date = dateStamp(now);
    const timestamp = gcsDate(now);
    const uri = this._uri(key);
    const params = new URLSearchParams(query);
    const scope = `${date}/auto/storage/goog4_request`;
    params.set('X-Goog-Algorithm', 'GOOG4-RSA-SHA256');
    params.set('X-Goog-Credential', `${this.clientEmail}/${scope}`);
    params.set('X-Goog-Date', timestamp);
    params.set('X-Goog-Expires', String(Math.max(1, Math.min(604_800, Number(expiresIn) || 900))));
    params.set('X-Goog-SignedHeaders', 'host');
    const canonicalRequest = [
      String(method).toUpperCase(),
      uri,
      canonicalQuery(params),
      `host:${this.endpoint}\n`,
      'host',
      'UNSIGNED-PAYLOAD',
    ].join('\n');
    const stringToSign = [
      'GOOG4-RSA-SHA256',
      timestamp,
      scope,
      sha256Hex(canonicalRequest),
    ].join('\n');
    return { headers: { ...headers }, params, stringToSign, uri };
  }

  /**
   * Compatibility-preserving synchronous signer. RNFS itself prefers
   * `presignAsync()` so request hot paths use the crypto thread pool.
   */
  presign(options = {}) {
    const input = this._signingInput(options);
    const signature = crypto.createSign('RSA-SHA256')
      .update(input.stringToSign)
      .sign(this.privateKey)
      .toString('hex');
    input.params.set('X-Goog-Signature', signature);
    return { url: this._url(input.uri, input.params), headers: input.headers };
  }

  async presignAsync(options = {}) {
    const input = this._signingInput(options);
    input.params.set('X-Goog-Signature', await asyncRsaSign(input.stringToSign, this.privateKey));
    return { url: this._url(input.uri, input.params), headers: input.headers };
  }

  async read({ key, range = null, signal = undefined, operation = null } = {}) {
    const { url, headers } = await this.presignAsync({ method: 'GET', key });
    if (range) headers.range = range;
    const { res } = await this.http.request({
      url, method: 'GET', headers, signal, operation,
      expect: { ok: [200, 206] },
    });
    return res;
  }

  async write(input = {}) {
    if (this.readOnly) throw readOnly('GCS mount is read-only');
    const headers = { 'content-type': input.contentType || 'application/octet-stream' };
    if (Number.isSafeInteger(Number(input.contentLength)) && Number(input.contentLength) >= 0) {
      headers['content-length'] = String(Number(input.contentLength));
    }
    if (input.ifMatch != null) headers['if-match'] = String(input.ifMatch);
    if (input.ifNoneMatch != null) headers['if-none-match'] = String(input.ifNoneMatch);
    const query = {};
    if (input.ifGenerationMatch != null) query.ifGenerationMatch = String(input.ifGenerationMatch);
    if (input.ifGenerationNotMatch != null) query.ifGenerationNotMatch = String(input.ifGenerationNotMatch);
    const signed = await this.presignAsync({ method: 'PUT', key: input.key, headers, query });
    const { res, headers: responseHeaders } = await this.http.request({
      url: signed.url,
      method: 'PUT',
      headers,
      body: input.stream,
      signal: input.signal,
      operation: input.operation,
      contentLength: input.contentLength,
      idempotent: input.idempotent === true || input.ifNoneMatch === '*' || input.idempotencyKey != null,
      idempotencyKey: input.idempotencyKey,
      expect: { ok: [200, 201] },
    });
    await drainStream(res, 0);
    return {
      ok: 1,
      etag: normalizeEtag(responseHeaders.etag),
      generation: responseHeaders['x-goog-generation'] || null,
      metageneration: responseHeaders['x-goog-metageneration'] || null,
    };
  }

  async remove(input = {}) {
    if (this.readOnly) throw readOnly('GCS mount is read-only');
    const query = {};
    if (input.ifGenerationMatch != null) query.ifGenerationMatch = String(input.ifGenerationMatch);
    const { url, headers } = await this.presignAsync({ method: 'DELETE', key: input.key, query });
    const response = await this.http.request({
      url, method: 'DELETE', headers, signal: input.signal, operation: input.operation,
      idempotent: true,
      expect: { ok: [200, 202, 204] },
    });
    await drainStream(response.res, 0);
    return { ok: 1 };
  }

  async stat(input = {}) {
    const { url, headers } = await this.presignAsync({ method: 'HEAD', key: input.key });
    try {
      const response = await this.http.request({
        url, method: 'HEAD', headers, signal: input.signal, operation: input.operation,
        expect: { ok: [200] },
      });
      const values = response.headers;
      return {
        type: 'file',
        size: Number(values['content-length'] || 0),
        contentType: values['content-type'] || null,
        etag: normalizeEtag(values.etag),
        lastModified: values['last-modified'] || null,
        generation: values['x-goog-generation'] || null,
        metageneration: values['x-goog-metageneration'] || null,
      };
    } catch (error) {
      if (error?.status === 404 || error?.details?.statusCode === 404) {
        throw notFound('GCS object not found', { key: input.key });
      }
      throw error;
    }
  }

  async exists(input = {}) {
    try { await this.stat(input); return true; }
    catch (error) {
      if (error?.code === 'RNFS_NOT_FOUND' || error?.status === 404) return false;
      throw error;
    }
  }

  async list(input = {}) {
    const query = { 'max-keys': String(Math.max(1, Math.min(1_000, Number(input.limit) || 1_000))) };
    if (input.prefix) query.prefix = normalizeObjectKey(input.prefix);
    if (input.delimiter) query.delimiter = input.delimiter;
    if (input.cursor) query.marker = String(input.cursor);
    const { url, headers } = await this.presignAsync({ method: 'GET', key: '', query });
    const { res } = await this.http.request({
      url, method: 'GET', headers, signal: input.signal, operation: input.operation,
      expect: { ok: [200] },
    });
    const xml = (await drainStream(res, Number(input.maxXmlBytes) || 2 * 1024 * 1024)).toString('utf8');
    return parseObjectListXml(xml, {
      maxBytes: Number(input.maxXmlBytes) || 2 * 1024 * 1024,
      maxItems: Math.max(1, Math.min(1_001, Number(input.limit) || 1_000)),
    });
  }

  async close() {
    if (this._ownsHttp) await this.http.close?.();
    this.privateKey = '';
    await super.close();
  }
}

export default GCSDriver;
```

## Change 10: `src/fs/src/fs/drivers/HttpReadOnlyDriver.js`

**File**: `src/fs/src/fs/drivers/HttpReadOnlyDriver.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

/**
 * Compatibility casing entrypoint.
 *
 * The historical public filename used `HttpReadOnlyDriver.js`, while the
 * implementation was shipped as `HttpReadonlyDriver.js`. Keep both paths
 * valid so Linux/package consumers and existing imports behave identically.
 */
export {
  HttpReadonlyDriver,
  HttpReadonlyDriver as HttpReadOnlyDriver,
  HttpReadonlyDriver as default,
} from './HttpReadonlyDriver.js';
```

## Change 11: `src/fs/src/fs/drivers/HttpReadonlyDriver.js`

**File**: `src/fs/src/fs/drivers/HttpReadonlyDriver.js`

**Anchor**: Locate this exact line or block:

```js
'use strict';

import { BaseDriver } from './BaseDriver.js';
import { HttpClient } from '../http/HttpClient.js';
import { normalizeObjectKey } from '../utils/path.js';
import { drainStream } from '../utils/stream.js';
import { notFound, readOnly } from '../errors.js';

function joinBase(baseUrl, key) {
  const base = String(baseUrl || '').replace(/\/+$/, '');
  const clean = normalizeObjectKey(key).split('/').map(encodeURIComponent).join('/');
  return clean ? `${base}/${clean}` : `${base}/`;
}

function cleanHeaders(headers = {}) {
  const out = {};
  for (const [key, value] of Object.entries(headers || {})) {
    if (value != null) out[String(key).toLowerCase()] = String(value);
  }
  return out;
}

export class HttpReadonlyDriver extends BaseDriver {
  constructor(options = {}) {
    super({ ...options, capabilities: ['read', 'stat', 'exists', 'presign'] });
    if (!options.baseUrl) throw new Error('[RNFS:HttpReadonlyDriver] baseUrl is required');
    this.baseUrl = String(options.baseUrl);
    this.headers = cleanHeaders(options.headers || {});
    this.http = options.http || new HttpClient(options.http || {});
  }

  async read({ key, path, range = null, signal = undefined } = {}) {
    const headers = { ...this.headers };
    if (range) headers.range = range;
    const { res } = await this.http.request({ url: joinBase(this.baseUrl, key ?? path), method: 'GET', headers, signal, expect: { ok: [200, 206] } });
    return res;
  }

  async stat({ key, path, signal = undefined } = {}) {
    try {
      const { headers } = await this.http.request({ url: joinBase(this.baseUrl, key ?? path), method: 'HEAD', headers: this.headers, signal, expect: { ok: [200] } });
      return {
        type: 'file',
        size: Number(headers['content-length'] || 0),
        contentType: headers['content-type'] || null,
        etag: String(headers.etag || '').replace(/^"|"$/g, '') || null,
        lastModified: headers['last-modified'] || null,
      };
    } catch (err) {
      if (err?.status === 404 || err?.details?.statusCode === 404) throw notFound('HTTP object not found', { key: key ?? path });
      throw err;
    }
  }

  async exists(input = {}) {
    try { await this.stat(input); return true; } catch (err) { if (err?.code === 'RNFS_NOT_FOUND' || err?.status === 404) return false; throw err; }
  }

  presign({ key, path } = {}) {
    return { url: joinBase(this.baseUrl, key ?? path), headers: { ...this.headers }, method: 'GET' };
  }

  async write() { throw readOnly('HTTP mount is read-only'); }
  async append() { throw readOnly('HTTP mount is read-only'); }
  async remove() { throw readOnly('HTTP mount is read-only'); }
  async mkdir() { throw readOnly('HTTP mount is read-only'); }
  async copy() { throw readOnly('HTTP mount is read-only'); }
  async move() { throw readOnly('HTTP mount is read-only'); }
}

export { HttpReadonlyDriver as HttpReadOnlyDriver };
```

**Action**: Replace it with:

**Payload**:

```js
'use strict';

import { BaseDriver } from './BaseDriver.js';
import { HttpClient } from '../http/HttpClient.js';
import { normalizeObjectKey } from '../utils/path.js';
import { notFound, readOnly, badRequest } from '../errors.js';

const FORBIDDEN_HEADER = new Set(['host', 'connection', 'content-length', 'transfer-encoding']);
const SECRET_HEADER = /^(?:authorization|proxy-authorization|cookie|x-api-key)$/i;

function joinBase(baseUrl, key = '') {
  const base = new URL(String(baseUrl));
  if (!['http:', 'https:'].includes(base.protocol)) throw badRequest('HTTP mount baseUrl must use http or https.');
  if (base.username || base.password) throw badRequest('HTTP mount credentials must not be embedded in baseUrl.');
  const clean = normalizeObjectKey(key);
  const basePath = base.pathname.endsWith('/') ? base.pathname : `${base.pathname}/`;
  const encoded = clean.split('/').filter(Boolean).map(encodeURIComponent).join('/');
  base.pathname = `${basePath}${encoded}`.replace(/\/{2,}/g, '/');
  base.search = '';
  base.hash = '';
  return base.toString();
}

function cleanHeaders(headers = {}) {
  const output = {};
  for (const [key, value] of Object.entries(headers || {})) {
    if (value == null) continue;
    const name = String(key).trim().toLowerCase();
    const text = String(value);
    if (!name || FORBIDDEN_HEADER.has(name)) throw badRequest(`HTTP mount header '${name}' is not configurable.`);
    if (/\r|\n/.test(name) || /\r|\n/.test(text)) throw badRequest('HTTP mount headers must not contain CR/LF characters.');
    output[name] = text;
  }
  return output;
}

function redactedHeaders(headers) {
  return Object.fromEntries(Object.entries(headers).map(([key, value]) => [
    key,
    SECRET_HEADER.test(key) ? '[redacted]' : value,
  ]));
}

export class HttpReadonlyDriver extends BaseDriver {
  constructor(options = {}) {
    super({
      ...options,
      name: options.name || 'http-readonly',
      readOnly: true,
      capabilities: ['read', 'range.read', 'stat', 'exists', 'presign'],
      capabilityDetails: {
        implementation: 'http-readonly',
        consistency: 'origin-defined',
        atomicity: { write: 'unsupported', move: 'unsupported' },
        range: { read: true, serverDependent: true },
        checksum: { etagIsContentHash: false },
      },
    });
    if (!options.baseUrl) throw new Error('[RNFS:HttpReadonlyDriver] baseUrl is required');
    this.baseUrl = String(options.baseUrl);
    this.headers = cleanHeaders(options.headers || {});
    this.presignEnabled = options.presign !== false && options.allowPresign !== false;
    this._ownsHttp = !options.http || typeof options.http.request !== 'function';
    this.http = this._ownsHttp
      ? new HttpClient({ ...(options.http || {}), network: options.network || options.http?.network })
      : options.http;
    joinBase(this.baseUrl, '');
  }

  async read(input = {}) {
    const headers = { ...this.headers };
    if (input.range) headers.range = input.range;
    const { res } = await this.http.request({
      url: joinBase(this.baseUrl, input.key ?? input.path),
      method: 'GET',
      headers,
      signal: input.signal,
      operation: input.operation,
      expect: { ok: [200, 206] },
    });
    return res;
  }

  async stat(input = {}) {
    try {
      const response = await this.http.request({
        url: joinBase(this.baseUrl, input.key ?? input.path),
        method: 'HEAD',
        headers: this.headers,
        signal: input.signal,
        operation: input.operation,
        expect: { ok: [200] },
      });
      const headers = response.headers;
      return {
        type: 'file',
        size: Number(headers['content-length'] || 0),
        contentType: headers['content-type'] || null,
        etag: String(headers.etag || '').replace(/^"|"$/g, '') || null,
        lastModified: headers['last-modified'] || null,
        cacheControl: headers['cache-control'] || null,
      };
    } catch (error) {
      if (error?.status === 404 || error?.details?.statusCode === 404) {
        throw notFound('HTTP object not found', { key: input.key ?? input.path });
      }
      throw error;
    }
  }

  async exists(input = {}) {
    try { await this.stat(input); return true; }
    catch (error) {
      if (error?.code === 'RNFS_NOT_FOUND' || error?.status === 404) return false;
      throw error;
    }
  }

  presign(input = {}) {
    if (!this.presignEnabled) throw readOnly('HTTP mount URL exposure is disabled by policy');
    return {
      url: joinBase(this.baseUrl, input.key ?? input.path),
      headers: { ...this.headers },
      redactedHeaders: redactedHeaders(this.headers),
      method: 'GET',
      expiresAt: null,
    };
  }

  async write() { throw readOnly('HTTP mount is read-only'); }
  async append() { throw readOnly('HTTP mount is read-only'); }
  async remove() { throw readOnly('HTTP mount is read-only'); }
  async mkdir() { throw readOnly('HTTP mount is read-only'); }
  async copy() { throw readOnly('HTTP mount is read-only'); }
  async move() { throw readOnly('HTTP mount is read-only'); }

  async close() {
    if (this._ownsHttp) await this.http.close?.();
    for (const key of Object.keys(this.headers)) this.headers[key] = '[redacted]';
    await super.close();
  }
}

export { HttpReadonlyDriver as HttpReadOnlyDriver };
export default HttpReadonlyDriver;
```

## Change 12: `src/fs/src/fs/drivers/LocalDriver.js`

**File**: `src/fs/src/fs/drivers/LocalDriver.js`

**Anchor**: Locate this exact line or block:

```js
'use strict';

import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { createReadStream, createWriteStream } from 'node:fs';
import { BaseDriver } from './BaseDriver.js';
import { safeJoin, normalizeVfsPath } from '../utils/path.js';
import { parseRangeHeader } from '../utils/range.js';
import { pipeline } from '../utils/stream.js';
import { readOnly, notFound, conflict, badRequest } from '../errors.js';
import { randomId } from '../utils/crypto.js';

async function fsyncFile(filePath) {
  const fh = await fsp.open(filePath, 'r');
  try { await fh.sync(); } finally { await fh.close(); }
}

async function fsyncDir(dirPath) {
  let dh;
  try {
    dh = await fsp.open(dirPath, 'r');
    await dh.sync();
  } catch {
    // Some filesystems/platforms do not support directory fsync.
  } finally {
    try { await dh?.close?.(); } catch {}
  }
}

export class LocalDriver extends BaseDriver {
  constructor(options = {}) {
    super({ ...options, capabilities: ['read', 'write', 'append', 'remove', 'mkdir', 'stat', 'exists', 'list', 'copy', 'move'] });
    if (!options.root) throw new Error('[RNFS:LocalDriver] root is required');
    this.root = path.resolve(String(options.root));
    this.readOnly = options.readOnly === true;
    this.fsync = options.fsync !== false;
    this.followSymlinks = options.followSymlinks === true;
    this.mode = Number.isInteger(options.mode) ? options.mode : 0o644;
    this.dirMode = Number.isInteger(options.dirMode) ? options.dirMode : 0o755;
  }

  resolve(relPath = '/') {
    return safeJoin(this.root, relPath);
  }

  async boot() {
    await fsp.mkdir(this.root, { recursive: true, mode: this.dirMode });
  }

  async stat({ path: relPath = '/' } = {}) {
    const abs = this.resolve(relPath);
    try {
      const st = this.followSymlinks ? await fsp.stat(abs) : await fsp.lstat(abs);
      if (st.isSymbolicLink() && !this.followSymlinks) throw badRequest('Symlinks are disabled for this mount');
      return {
        type: st.isDirectory() ? 'dir' : 'file',
        size: st.size,
        mtimeMs: st.mtimeMs,
        ctimeMs: st.ctimeMs,
        atimeMs: st.atimeMs,
        birthtimeMs: st.birthtimeMs,
        mode: st.mode,
        inode: st.ino,
      };
    } catch (err) {
      if (err?.code === 'ENOENT') throw notFound('Local path not found', { path: relPath });
      throw err;
    }
  }

  async exists({ path: relPath = '/' } = {}) {
    try {
      await fsp.access(this.resolve(relPath), fs.constants.F_OK);
      return true;
    } catch {
      return false;
    }
  }

  async mkdir({ path: relPath = '/' } = {}) {
    this._assertWritable();
    await fsp.mkdir(this.resolve(relPath), { recursive: true, mode: this.dirMode });
    return { ok: 1 };
  }

  async read({ path: relPath = '/', range = null } = {}) {
    const abs = this.resolve(relPath);
    const st = await this.stat({ path: relPath });
    if (st.type !== 'file') throw badRequest('Cannot read a directory as a file');
    const parsedRange = parseRangeHeader(range, st.size);
    if (parsedRange?.unsatisfiable) throw badRequest('Requested range is not satisfiable', parsedRange);
    const opts = parsedRange ? { start: parsedRange.start, end: parsedRange.end } : {};
    const stream = createReadStream(abs, opts);
    stream.rnfs = { size: st.size, range: parsedRange || null };
    return stream;
  }

  async write({ path: relPath = '/', stream, overwrite = true } = {}) {
    this._assertWritable();
    const abs = this.resolve(relPath);
    const dir = path.dirname(abs);
    await fsp.mkdir(dir, { recursive: true, mode: this.dirMode });

    if (!overwrite && await this.exists({ path: relPath })) {
      throw conflict('Local file already exists', { path: relPath });
    }

    const tmp = path.join(dir, `.rnfs.${process.pid}.${Date.now()}.${randomId(8)}.tmp`);
    const out = createWriteStream(tmp, { flags: 'wx', mode: this.mode });
    try {
      await pipeline(stream, out);
      if (this.fsync) await fsyncFile(tmp);
      await fsp.rename(tmp, abs);
      if (this.fsync) await fsyncDir(dir);
      const st = await fsp.stat(abs);
      return { ok: 1, path: normalizeVfsPath(relPath), size: st.size, mtimeMs: st.mtimeMs };
    } catch (err) {
      try { await fsp.rm(tmp, { force: true }); } catch {}
      throw err;
    }
  }

  async append({ path: relPath = '/', stream } = {}) {
    this._assertWritable();
    const abs = this.resolve(relPath);
    await fsp.mkdir(path.dirname(abs), { recursive: true, mode: this.dirMode });
    const out = createWriteStream(abs, { flags: 'a', mode: this.mode });
    await pipeline(stream, out);
    if (this.fsync) await fsyncFile(abs);
    const st = await fsp.stat(abs);
    return { ok: 1, path: normalizeVfsPath(relPath), size: st.size };
  }

  async remove({ path: relPath = '/', recursive = false } = {}) {
    this._assertWritable();
    const abs = this.resolve(relPath);
    await fsp.rm(abs, { recursive, force: true });
    if (this.fsync) await fsyncDir(path.dirname(abs));
    return { ok: 1 };
  }

  async list({ path: relPath = '/', recursive = false, limit = 1000, cursor = 0 } = {}) {
    const root = this.resolve(relPath);
    const out = [];
    const startIndex = Math.max(0, Number(cursor) || 0);
    let index = 0;
    let nextCursor = null;

    const walk = async (absDir, prefix) => {
      const entries = await fsp.readdir(absDir, { withFileTypes: true });
      for (const entry of entries) {
        const abs = path.join(absDir, entry.name);
        const rel = normalizeVfsPath(path.posix.join(prefix.replace(/\\/g, '/'), entry.name));
        if (index++ < startIndex) continue;
        if (out.length >= limit) { nextCursor = index - 1; return; }
        if (entry.isSymbolicLink() && !this.followSymlinks) continue;
        const st = await fsp.lstat(abs);
        out.push({
          name: entry.name,
          path: rel,
          type: entry.isDirectory() ? 'dir' : 'file',
          size: st.size,
          mtimeMs: st.mtimeMs,
        });
        if (recursive && entry.isDirectory()) {
          await walk(abs, rel);
          if (nextCursor !== null) return;
        }
      }
    };

    await walk(root, normalizeVfsPath(relPath));
    return { items: out, nextCursor, truncated: nextCursor !== null };
  }

  async copy({ srcPath, dstPath, overwrite = true } = {}) {
    this._assertWritable();
    const src = this.resolve(srcPath);
    const dst = this.resolve(dstPath);
    await fsp.mkdir(path.dirname(dst), { recursive: true, mode: this.dirMode });
    const flags = overwrite ? 0 : fs.constants.COPYFILE_EXCL;
    await fsp.copyFile(src, dst, flags);
    if (this.fsync) await fsyncDir(path.dirname(dst));
    const st = await fsp.stat(dst);
    return { ok: 1, size: st.size };
  }

  async move({ srcPath, dstPath, overwrite = true } = {}) {
    this._assertWritable();
    const src = this.resolve(srcPath);
    const dst = this.resolve(dstPath);
    await fsp.mkdir(path.dirname(dst), { recursive: true, mode: this.dirMode });
    if (!overwrite && await this.exists({ path: dstPath })) throw conflict('Destination exists', { path: dstPath });
    await fsp.rename(src, dst);
    if (this.fsync) await fsyncDir(path.dirname(dst));
    return { ok: 1 };
  }

  _assertWritable() {
    if (this.readOnly) throw readOnly('Local mount is read-only');
  }
}
```

**Action**: Replace it with:

**Payload**:

```js
'use strict';

import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { createReadStream, createWriteStream } from 'node:fs';
import { BaseDriver } from './BaseDriver.js';
import { safeJoin, normalizeVfsPath } from '../utils/path.js';
import { parseRangeHeader } from '../utils/range.js';
import { pipeline } from '../utils/stream.js';
import { StorageCapability } from '../contracts/capabilities.js';
import {
  readOnly,
  notFound,
  conflict,
  badRequest,
  notImplemented,
  RNFSSecurityError,
} from '../errors.js';
import { randomId } from '../utils/crypto.js';

async function fsyncFile(filePath) {
  const handle = await fsp.open(filePath, 'r');
  try { await handle.sync(); } finally { await handle.close(); }
}

async function fsyncDir(dirPath) {
  let handle;
  try {
    handle = await fsp.open(dirPath, 'r');
    await handle.sync();
  } catch {
    // Directory fsync is unavailable on some platforms and filesystems.
  } finally {
    try { await handle?.close?.(); } catch {}
  }
}

function throwIfAborted(signal, phase) {
  if (!signal?.aborted) return;
  if (signal.reason instanceof Error) throw signal.reason;
  throw Object.assign(new Error(`Filesystem operation aborted during ${phase}.`), { name: 'AbortError', code: 'ABORT_ERR' });
}

function inside(root, candidate) {
  const relative = path.relative(root, candidate);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

export class LocalDriver extends BaseDriver {
  constructor(options = {}) {
    super({
      ...options,
      capabilities: [
        StorageCapability.READ,
        StorageCapability.RANGE_READ,
        StorageCapability.WRITE,
        StorageCapability.APPEND,
        StorageCapability.REMOVE,
        StorageCapability.MKDIR,
        StorageCapability.STAT,
        StorageCapability.EXISTS,
        StorageCapability.LIST,
        StorageCapability.COPY,
        StorageCapability.MOVE,
        StorageCapability.ATOMIC_REPLACE,
        StorageCapability.ATOMIC_MOVE,
        StorageCapability.CONDITIONAL_WRITE,
      ],
    });
    if (!options.root) throw new Error('[RNFS:LocalDriver] root is required');
    this.root = path.resolve(String(options.root));
    this.realRoot = null;
    this.readOnly = options.readOnly === true;
    this.fsync = options.fsync !== false;
    this.followSymlinks = options.followSymlinks === true;
    this.mode = Number.isInteger(options.mode) ? options.mode : 0o644;
    this.dirMode = Number.isInteger(options.dirMode) ? options.dirMode : 0o755;
    this.allowRootDelete = options.allowRootDelete === true;
  }

  resolve(relPath = '/') {
    return safeJoin(this.root, relPath);
  }

  async boot() {
    await fsp.mkdir(this.root, { recursive: true, mode: this.dirMode });
    this.realRoot = await fsp.realpath(this.root);
  }

  async stat({ path: relPath = '/', signal = undefined } = {}) {
    throwIfAborted(signal, 'stat');
    const abs = await this._securePath(relPath, { mustExist: true, signal });
    try {
      const stat = this.followSymlinks ? await fsp.stat(abs) : await fsp.lstat(abs);
      if (stat.isSymbolicLink() && !this.followSymlinks) this._symlinkError(relPath);
      return {
        type: stat.isDirectory() ? 'dir' : 'file',
        size: stat.size,
        mtimeMs: stat.mtimeMs,
        ctimeMs: stat.ctimeMs,
        atimeMs: stat.atimeMs,
        birthtimeMs: stat.birthtimeMs,
        mode: stat.mode,
        inode: stat.ino,
      };
    } catch (error) {
      if (error?.code === 'ENOENT') throw notFound('Local path not found', { path: relPath });
      throw error;
    }
  }

  async exists({ path: relPath = '/', signal = undefined } = {}) {
    throwIfAborted(signal, 'exists');
    try {
      await this._securePath(relPath, { mustExist: true, signal });
      return true;
    } catch (error) {
      if (error?.code === 'RNFS_NOT_FOUND' || error?.code === 'ENOENT') return false;
      throw error;
    }
  }

  async mkdir({ path: relPath = '/', signal = undefined } = {}) {
    this._assertWritable();
    throwIfAborted(signal, 'mkdir');
    const abs = await this._securePath(relPath, { mustExist: false, signal });
    await fsp.mkdir(abs, { recursive: true, mode: this.dirMode });
    await this._securePath(relPath, { mustExist: true, signal });
    if (this.fsync) await fsyncDir(path.dirname(abs));
    return { ok: 1 };
  }

  async read({ path: relPath = '/', range = null, signal = undefined } = {}) {
    throwIfAborted(signal, 'read');
    const abs = await this._securePath(relPath, { mustExist: true, signal });
    const stat = await this.stat({ path: relPath, signal });
    if (stat.type !== 'file') throw badRequest('Cannot read a directory as a file');
    const parsedRange = parseRangeHeader(range, stat.size);
    if (parsedRange?.unsatisfiable) throw badRequest('Requested range is not satisfiable', parsedRange);
    const options = {
      ...(parsedRange ? { start: parsedRange.start, end: parsedRange.end } : {}),
      ...(signal ? { signal } : {}),
    };
    const stream = createReadStream(abs, options);
    stream.rnfs = { size: stat.size, range: parsedRange || null };
    return stream;
  }

  async write({ path: relPath = '/', stream, overwrite = true, ifNoneMatch = undefined, ifMatch = undefined, signal = undefined } = {}) {
    this._assertWritable();
    throwIfAborted(signal, 'write');
    if (ifMatch != null) {
      throw notImplemented('Local conditional writes currently support ifNoneMatch="*" only.', {
        code: 'RNFS_PRECONDITION_UNSUPPORTED',
        path: relPath,
        precondition: 'ifMatch',
      });
    }
    if (ifNoneMatch != null && ifNoneMatch !== '*') {
      throw badRequest('Local ifNoneMatch only supports the wildcard value "*".', { path: relPath });
    }
    const abs = await this._securePath(relPath, { mustExist: false, signal });
    return this._writeAtomic(abs, relPath, stream, { overwrite: ifNoneMatch === '*' ? false : overwrite, signal });
  }

  async append({ path: relPath = '/', stream, signal = undefined } = {}) {
    this._assertWritable();
    throwIfAborted(signal, 'append');
    const abs = await this._securePath(relPath, { mustExist: false, signal });
    await fsp.mkdir(path.dirname(abs), { recursive: true, mode: this.dirMode });
    await this._securePath(normalizeVfsPath(path.dirname(relPath)), { mustExist: true, signal });
    const output = createWriteStream(abs, { flags: 'a', mode: this.mode, ...(signal ? { signal } : {}) });
    await (signal ? pipeline(stream, output, { signal }) : pipeline(stream, output));
    if (this.fsync) await fsyncFile(abs);
    const stat = await fsp.stat(abs);
    return { ok: 1, path: normalizeVfsPath(relPath), size: stat.size, atomic: false };
  }

  async remove({ path: relPath = '/', recursive = false, signal = undefined, allowRoot = false } = {}) {
    this._assertWritable();
    throwIfAborted(signal, 'remove');
    const normalized = normalizeVfsPath(relPath);
    if (normalized === '/' && !(allowRoot || this.allowRootDelete)) {
      throw badRequest('Removing the filesystem mount root requires allowRoot=true.');
    }
    const abs = await this._securePath(relPath, { mustExist: false, signal });
    await fsp.rm(abs, { recursive, force: true });
    if (this.fsync) await fsyncDir(path.dirname(abs));
    return { ok: 1 };
  }

  async list({ path: relPath = '/', recursive = false, limit = 1000, cursor = 0, signal = undefined } = {}) {
    throwIfAborted(signal, 'list');
    const root = await this._securePath(relPath, { mustExist: true, signal });
    const maximum = Math.max(1, Math.min(100_000, Number(limit) || 1000));
    const startIndex = Math.max(0, Number(cursor) || 0);
    const output = [];
    const stack = [{ absolute: root, prefix: normalizeVfsPath(relPath) }];
    let index = 0;
    let nextCursor = null;

    while (stack.length && output.length < maximum) {
      throwIfAborted(signal, 'list');
      const current = stack.pop();
      let directory;
      try { directory = await fsp.opendir(current.absolute); }
      catch (error) {
        if (error?.code === 'ENOENT') throw notFound('Local directory not found', { path: relPath });
        throw error;
      }
      const childDirectories = [];
      try {
        for await (const entry of directory) {
          throwIfAborted(signal, 'list');
          const absolute = path.join(current.absolute, entry.name);
          const relative = normalizeVfsPath(path.posix.join(current.prefix.replace(/\\/g, '/'), entry.name));
          if (entry.isSymbolicLink()) {
            if (!this.followSymlinks) continue;
            await this._securePath(relative, { mustExist: true, signal });
          }
          const stat = this.followSymlinks ? await fsp.stat(absolute) : await fsp.lstat(absolute);
          const rowIndex = index++;
          if (rowIndex >= startIndex) {
            output.push({
              name: entry.name,
              path: relative,
              type: stat.isDirectory() ? 'dir' : 'file',
              size: stat.size,
              mtimeMs: stat.mtimeMs,
            });
          }
          if (recursive && stat.isDirectory()) childDirectories.push({ absolute, prefix: relative });
          if (output.length >= maximum) {
            nextCursor = index;
            break;
          }
        }
      } finally {
        try { await directory.close(); } catch {}
      }
      for (let child = childDirectories.length - 1; child >= 0; child--) stack.push(childDirectories[child]);
    }

    return { items: output, nextCursor, truncated: nextCursor !== null };
  }

  async copy({ srcPath, dstPath, overwrite = true, signal = undefined } = {}) {
    this._assertWritable();
    throwIfAborted(signal, 'copy');
    const source = await this._securePath(srcPath, { mustExist: true, signal });
    const destination = await this._securePath(dstPath, { mustExist: false, signal });
    const sourceStat = await fsp.stat(source);
    if (!sourceStat.isFile()) throw badRequest('Local copy currently supports files only.');
    const input = createReadStream(source, signal ? { signal } : undefined);
    const result = await this._writeAtomic(destination, dstPath, input, { overwrite, signal });
    return { ...result, copied: true, atomic: true };
  }

  async move({ srcPath, dstPath, overwrite = true, signal = undefined } = {}) {
    this._assertWritable();
    throwIfAborted(signal, 'move');
    const source = await this._securePath(srcPath, { mustExist: true, signal });
    const destination = await this._securePath(dstPath, { mustExist: false, signal });
    await fsp.mkdir(path.dirname(destination), { recursive: true, mode: this.dirMode });
    await this._securePath(normalizeVfsPath(path.dirname(dstPath)), { mustExist: true, signal });
    if (!overwrite && await this.exists({ path: dstPath, signal })) throw conflict('Destination exists', { path: dstPath });
    try {
      await fsp.rename(source, destination);
    } catch (error) {
      if (error?.code === 'EXDEV') throw notImplemented('Cross-device local move requires the RNFS transfer fallback.', {
        srcPath,
        dstPath,
      });
      throw error;
    }
    if (this.fsync) {
      await fsyncDir(path.dirname(source));
      if (path.dirname(source) !== path.dirname(destination)) await fsyncDir(path.dirname(destination));
    }
    return { ok: 1, atomic: true };
  }

  async _writeAtomic(abs, relPath, stream, { overwrite, signal }) {
    const directory = path.dirname(abs);
    await fsp.mkdir(directory, { recursive: true, mode: this.dirMode });
    await this._securePath(normalizeVfsPath(path.dirname(relPath)), { mustExist: true, signal });
    const temporary = path.join(directory, `.rnfs.${process.pid}.${Date.now()}.${randomId(8)}.tmp`);
    const output = createWriteStream(temporary, { flags: 'wx', mode: this.mode, ...(signal ? { signal } : {}) });
    try {
      await (signal ? pipeline(stream, output, { signal }) : pipeline(stream, output));
      if (this.fsync) await fsyncFile(temporary);
      throwIfAborted(signal, 'commit');
      if (overwrite) {
        await fsp.rename(temporary, abs);
      } else {
        try {
          await fsp.link(temporary, abs);
        } catch (error) {
          if (error?.code === 'EEXIST') throw conflict('Local file already exists', { path: relPath });
          throw error;
        }
        await fsp.unlink(temporary);
      }
      if (this.fsync) await fsyncDir(directory);
      const stat = await fsp.stat(abs);
      return {
        ok: 1,
        path: normalizeVfsPath(relPath),
        size: stat.size,
        mtimeMs: stat.mtimeMs,
        atomic: true,
        durability: this.fsync ? 'file+directory-fsync' : 'rename',
      };
    } catch (error) {
      try { await fsp.rm(temporary, { force: true }); } catch {}
      throw error;
    }
  }

  async _securePath(relPath, options = {}) {
    if (!this.realRoot) await this.boot();
    throwIfAborted(options.signal, 'path-resolution');
    const absolute = this.resolve(relPath);
    const relative = path.relative(this.root, absolute);
    const segments = relative === '' ? [] : relative.split(path.sep).filter(Boolean);
    let current = this.root;

    for (const segment of segments) {
      current = path.join(current, segment);
      let stat;
      try { stat = await fsp.lstat(current); }
      catch (error) {
        if (error?.code === 'ENOENT') {
          if (options.mustExist) throw notFound('Local path not found', { path: relPath });
          break;
        }
        throw error;
      }
      if (stat.isSymbolicLink() && !this.followSymlinks) this._symlinkError(relPath, current);
      const resolved = await fsp.realpath(current);
      if (!inside(this.realRoot, resolved)) {
        throw new RNFSSecurityError('Local path resolves outside the configured mount root.', {
          code: 'RNFS_LOCAL_MOUNT_ESCAPE',
          details: { path: relPath },
        });
      }
    }

    if (options.mustExist) {
      try {
        const resolved = await fsp.realpath(absolute);
        if (!inside(this.realRoot, resolved)) {
          throw new RNFSSecurityError('Local path resolves outside the configured mount root.', {
            code: 'RNFS_LOCAL_MOUNT_ESCAPE',
            details: { path: relPath },
          });
        }
      } catch (error) {
        if (error?.code === 'ENOENT') throw notFound('Local path not found', { path: relPath });
        throw error;
      }
    }
    return absolute;
  }

  _symlinkError(relPath, absolute = null) {
    throw new RNFSSecurityError('Symlinks are disabled for this filesystem mount.', {
      code: 'RNFS_LOCAL_SYMLINK_DENIED',
      details: { path: relPath, component: absolute ? path.basename(absolute) : null },
    });
  }

  _assertWritable() {
    if (this.readOnly) throw readOnly('Local mount is read-only');
  }
}
```

## Change 13: `src/fs/src/fs/drivers/MemoryDriver.js`

**File**: `src/fs/src/fs/drivers/MemoryDriver.js`

**Anchor**: Locate this exact line or block:

```js
'use strict';

import crypto from 'node:crypto';
import { Readable } from 'node:stream';
import { BaseDriver } from './BaseDriver.js';
import { normalizeObjectKey, normalizeVfsPath } from '../utils/path.js';
import { notFound, readOnly, conflict, tooLarge } from '../errors.js';

function nowMs() { return Date.now(); }
function toKey(input = {}) {
  return normalizeObjectKey(input.key ?? input.path ?? '/');
}
function etag(buffer) {
  return crypto.createHash('md5').update(buffer).digest('hex');
}

async function readAll(stream, maxBytes = 0) {
  const chunks = [];
  let total = 0;
  for await (const chunk of stream) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (maxBytes > 0 && total > maxBytes) throw tooLarge(`Memory object exceeded maxBytes=${maxBytes}`, { maxBytes });
    chunks.push(buf);
  }
  return Buffer.concat(chunks, total);
}

function contentRangeSlice(buffer, range) {
  if (!range) return buffer;
  const m = /^bytes=(\d*)-(\d*)$/i.exec(String(range).trim());
  if (!m) return buffer;
  const len = buffer.length;
  const start = m[1] ? Number(m[1]) : 0;
  const end = m[2] ? Math.min(Number(m[2]), len - 1) : len - 1;
  if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= len) return Buffer.alloc(0);
  return buffer.subarray(start, end + 1);
}

export class MemoryDriver extends BaseDriver {
  constructor(options = {}) {
    super({ ...options, capabilities: ['read', 'write', 'append', 'remove', 'mkdir', 'stat', 'exists', 'list', 'copy', 'move'] });
    this.readOnly = options.readOnly === true;
    this.maxBytes = Number(options.maxBytes || 0);
    this.objects = new Map();
    this.directories = new Set(['']);
  }

  async read(input = {}) {
    const key = toKey(input);
    const obj = this.objects.get(key);
    if (!obj) throw notFound('Memory object not found', { key });
    return Readable.from([contentRangeSlice(obj.body, input.range)]);
  }

  async write(input = {}) {
    this._assertWritable();
    const key = toKey(input);
    const body = await readAll(input.stream, this.maxBytes);
    this._rememberParents(key);
    const record = {
      body,
      type: 'file',
      size: body.length,
      contentType: input.contentType || 'application/octet-stream',
      metadata: { ...(input.metadata || {}) },
      etag: etag(body),
      mtimeMs: nowMs(),
    };
    this.objects.set(key, record);
    return { ok: 1, size: record.size, etag: record.etag, contentType: record.contentType };
  }

  async append(input = {}) {
    this._assertWritable();
    const key = toKey(input);
    const existing = this.objects.get(key);
    const incoming = await readAll(input.stream, this.maxBytes);
    const body = existing ? Buffer.concat([existing.body, incoming]) : incoming;
    this._rememberParents(key);
    const record = {
      body,
      type: 'file',
      size: body.length,
      contentType: existing?.contentType || input.contentType || 'application/octet-stream',
      metadata: existing?.metadata || {},
      etag: etag(body),
      mtimeMs: nowMs(),
    };
    this.objects.set(key, record);
    return { ok: 1, size: record.size, etag: record.etag };
  }

  async mkdir(input = {}) {
    this._assertWritable();
    const key = toKey(input);
    this._rememberParents(key);
    this.directories.add(key);
    return { ok: 1 };
  }

  async remove(input = {}) {
    this._assertWritable();
    const key = toKey(input);
    const recursive = input.recursive !== false;
    if (this.objects.has(key)) {
      this.objects.delete(key);
      return { ok: 1 };
    }
    const prefix = key ? key + '/' : '';
    const hasChildren = [...this.objects.keys()].some((entry) => entry.startsWith(prefix));
    if (hasChildren && !recursive) throw conflict('Memory directory is not empty', { key });
    for (const entry of [...this.objects.keys()]) if (entry.startsWith(prefix)) this.objects.delete(entry);
    for (const dir of [...this.directories]) if (dir === key || dir.startsWith(prefix)) this.directories.delete(dir);
    return { ok: 1 };
  }

  async stat(input = {}) {
    const key = toKey(input);
    const obj = this.objects.get(key);
    if (obj) {
      return {
        type: 'file',
        size: obj.size,
        contentType: obj.contentType,
        etag: obj.etag,
        mtimeMs: obj.mtimeMs,
        metadata: { ...(obj.metadata || {}) },
      };
    }
    if (this.directories.has(key)) return { type: 'dir', size: 0, mtimeMs: null };
    throw notFound('Memory object not found', { key });
  }

  async exists(input = {}) {
    const key = toKey(input);
    return this.objects.has(key) || this.directories.has(key);
  }

  async list(input = {}) {
    const prefix = toKey({ key: input.prefix ?? input.key ?? input.path ?? '' }).replace(/\/+$/, '');
    const recursive = input.recursive === true;
    const limit = Math.max(1, Math.min(10_000, Number(input.limit) || 1000));
    const cursor = Math.max(0, Number(input.cursor) || 0);
    const base = prefix ? prefix + '/' : '';
    const seenDirs = new Set();
    const rows = [];

    for (const [key, obj] of this.objects) {
      if (prefix && key !== prefix && !key.startsWith(base)) continue;
      if (key === prefix) continue;
      const rest = prefix ? key.slice(base.length) : key;
      if (!recursive && rest.includes('/')) {
        const dirName = rest.split('/')[0];
        const dirPath = base + dirName;
        if (!seenDirs.has(dirPath)) {
          seenDirs.add(dirPath);
          rows.push({ name: dirName, path: normalizeVfsPath('/' + dirPath), type: 'dir', size: 0, mtimeMs: null });
        }
        continue;
      }
      const name = key.split('/').pop() || key;
      rows.push({ name, path: normalizeVfsPath('/' + key), type: 'file', size: obj.size, mtimeMs: obj.mtimeMs, contentType: obj.contentType, etag: obj.etag });
    }

    rows.sort((a, b) => a.path.localeCompare(b.path));
    const items = rows.slice(cursor, cursor + limit);
    const nextCursor = cursor + limit < rows.length ? cursor + limit : null;
    return { items, nextCursor, truncated: nextCursor !== null };
  }

  async copy(input = {}) {
    this._assertWritable();
    const srcKey = normalizeObjectKey(input.srcKey ?? input.srcPath);
    const dstKey = normalizeObjectKey(input.dstKey ?? input.dstPath);
    if (!input.overwrite && this.objects.has(dstKey)) throw conflict('Memory destination exists', { key: dstKey });
    const src = this.objects.get(srcKey);
    if (!src) throw notFound('Memory source not found', { key: srcKey });
    const body = Buffer.from(src.body);
    this._rememberParents(dstKey);
    this.objects.set(dstKey, { ...src, body, etag: etag(body), mtimeMs: nowMs() });
    return { ok: 1, size: body.length, etag: etag(body) };
  }

  async move(input = {}) {
    this._assertWritable();
    const copy = await this.copy(input);
    const srcKey = normalizeObjectKey(input.srcKey ?? input.srcPath);
    this.objects.delete(srcKey);
    return copy;
  }

  _rememberParents(key) {
    const parts = normalizeObjectKey(key).split('/').filter(Boolean);
    let cur = '';
    for (let i = 0; i < parts.length - 1; i++) {
      cur = cur ? `${cur}/${parts[i]}` : parts[i];
      this.directories.add(cur);
    }
  }

  _assertWritable() {
    if (this.readOnly) throw readOnly('Memory mount is read-only');
  }
}
```

**Action**: Replace it with:

**Payload**:

```js
'use strict';

import crypto from 'node:crypto';
import { Readable } from 'node:stream';
import { BaseDriver } from './BaseDriver.js';
import { normalizeObjectKey, normalizeVfsPath } from '../utils/path.js';
import { parseRangeHeader } from '../utils/range.js';
import { notFound, readOnly, conflict, tooLarge, aborted } from '../errors.js';
import { parseBytes } from '../utils/bytes.js';

function nowMs() { return Date.now(); }
function toKey(input = {}) { return normalizeObjectKey(input.key ?? input.path ?? '/'); }
function etag(buffer) { return crypto.createHash('md5').update(buffer).digest('hex'); }
function throwIfAborted(signal) {
  if (!signal?.aborted) return;
  throw signal.reason instanceof Error ? signal.reason : aborted();
}

async function readAll(stream, options = {}) {
  const maxBytes = Math.max(0, Number(options.maxBytes || 0));
  const signal = options.signal || null;
  const chunks = [];
  let total = 0;
  throwIfAborted(signal);
  for await (const chunk of stream) {
    throwIfAborted(signal);
    const buffer = Buffer.isBuffer(chunk) ? Buffer.from(chunk) : Buffer.from(chunk);
    total += buffer.length;
    if (maxBytes > 0 && total > maxBytes) {
      throw tooLarge(`Memory object exceeded maxBytes=${maxBytes}`, { maxBytes, observedBytes: total });
    }
    chunks.push(buffer);
  }
  throwIfAborted(signal);
  return Buffer.concat(chunks, total);
}

function rangeSlice(buffer, header) {
  if (!header) return { body: buffer, range: null };
  const range = parseRangeHeader(header, buffer.length);
  if (range?.unsatisfiable) {
    throw Object.assign(conflict('Requested byte range is not satisfiable', {
      range: header,
      size: buffer.length,
    }), { code: 'RNFS_RANGE_NOT_SATISFIABLE', status: 416 });
  }
  return {
    body: buffer.subarray(range.start, range.end + 1),
    range,
  };
}

export class MemoryDriver extends BaseDriver {
  constructor(options = {}) {
    super({
      ...options,
      name: options.name || 'memory',
      capabilities: [
        'read', 'range.read', 'write', 'append', 'remove', 'mkdir', 'stat',
        'exists', 'list', 'copy', 'move', 'checksum', 'conditional.write',
      ],
    });
    this.readOnly = options.readOnly === true;
    this.maxBytes = parseBytes(options.maxBytes, 0);
    this.maxTotalBytes = parseBytes(options.maxTotalBytes ?? options.memoryBudgetBytes, 0);
    this.maxScan = Math.max(1, Number(options.maxScan || 100_000));
    this.objects = new Map();
    this.directories = new Set(['']);
    this.usedBytes = 0;
  }

  async read(input = {}) {
    throwIfAborted(input.signal);
    const key = toKey(input);
    const object = this.objects.get(key);
    if (!object) throw notFound('Memory object not found', { key });
    const selected = rangeSlice(object.body, input.range);
    const stream = Readable.from([selected.body], { objectMode: false });
    stream.rnfsRange = selected.range;
    stream.rnfsSize = object.size;
    return stream;
  }

  async write(input = {}) {
    this._assertWritable();
    throwIfAborted(input.signal);
    const key = toKey(input);
    const current = this.objects.get(key);
    if (current && input.overwrite === false) throw conflict('Memory destination exists', { key });
    if (input.ifNoneMatch === '*' && current) {
      throw Object.assign(conflict('Memory object already exists', { key }), {
        code: 'RNFS_PRECONDITION_FAILED',
        status: 412,
      });
    }
    if (input.ifMatch != null && (!current || String(current.etag) !== String(input.ifMatch).replace(/^"|"$/g, ''))) {
      throw Object.assign(conflict('Memory object ETag precondition failed', { key }), {
        code: 'RNFS_PRECONDITION_FAILED',
        status: 412,
      });
    }

    const body = await readAll(input.stream, { maxBytes: this.maxBytes, signal: input.signal });
    this._reserve(body.length - (current?.size || 0), key);
    this._rememberParents(key);
    const record = {
      body,
      type: 'file',
      size: body.length,
      contentType: input.contentType || 'application/octet-stream',
      metadata: structuredCloneSafe(input.metadata || {}),
      etag: etag(body),
      mtimeMs: nowMs(),
    };
    this.objects.set(key, record);
    return { ok: 1, size: record.size, etag: record.etag, contentType: record.contentType };
  }

  async append(input = {}) {
    this._assertWritable();
    throwIfAborted(input.signal);
    const key = toKey(input);
    const existing = this.objects.get(key);
    const incomingLimit = this.maxBytes > 0
      ? Math.max(0, this.maxBytes - (existing?.size || 0))
      : 0;
    if (this.maxBytes > 0 && incomingLimit === 0 && existing?.size >= this.maxBytes) {
      throw tooLarge(`Memory object exceeded maxBytes=${this.maxBytes}`, { key, maxBytes: this.maxBytes });
    }
    const incoming = await readAll(input.stream, { maxBytes: incomingLimit, signal: input.signal });
    const body = existing ? Buffer.concat([existing.body, incoming], existing.size + incoming.length) : incoming;
    if (this.maxBytes > 0 && body.length > this.maxBytes) {
      throw tooLarge(`Memory object exceeded maxBytes=${this.maxBytes}`, { key, maxBytes: this.maxBytes, observedBytes: body.length });
    }
    this._reserve(incoming.length, key);
    this._rememberParents(key);
    const record = {
      body,
      type: 'file',
      size: body.length,
      contentType: existing?.contentType || input.contentType || 'application/octet-stream',
      metadata: structuredCloneSafe(existing?.metadata || input.metadata || {}),
      etag: etag(body),
      mtimeMs: nowMs(),
    };
    this.objects.set(key, record);
    return { ok: 1, size: record.size, etag: record.etag };
  }

  async mkdir(input = {}) {
    this._assertWritable();
    throwIfAborted(input.signal);
    const key = toKey(input);
    this._rememberParents(key);
    this.directories.add(key);
    return { ok: 1 };
  }

  async remove(input = {}) {
    this._assertWritable();
    throwIfAborted(input.signal);
    const key = toKey(input);
    if (!key && input.allowRoot !== true) throw conflict('Refusing to remove the memory mount root', { key });
    const recursive = input.recursive !== false;
    if (this.objects.has(key)) {
      const object = this.objects.get(key);
      this.objects.delete(key);
      this.usedBytes = Math.max(0, this.usedBytes - object.size);
      return { ok: 1 };
    }
    const prefix = key ? `${key}/` : '';
    const children = [...this.objects.keys()].filter((entry) => entry.startsWith(prefix));
    if (children.length && !recursive) throw conflict('Memory directory is not empty', { key });
    for (const entry of children) {
      const object = this.objects.get(entry);
      this.objects.delete(entry);
      this.usedBytes = Math.max(0, this.usedBytes - (object?.size || 0));
    }
    for (const directory of [...this.directories]) {
      if (directory === key || directory.startsWith(prefix)) this.directories.delete(directory);
    }
    return { ok: 1, removed: children.length };
  }

  async stat(input = {}) {
    throwIfAborted(input.signal);
    const key = toKey(input);
    const object = this.objects.get(key);
    if (object) {
      return {
        type: 'file',
        size: object.size,
        contentType: object.contentType,
        etag: object.etag,
        mtimeMs: object.mtimeMs,
        metadata: structuredCloneSafe(object.metadata || {}),
      };
    }
    if (this.directories.has(key)) return { type: 'dir', size: 0, mtimeMs: null };
    throw notFound('Memory object not found', { key });
  }

  async exists(input = {}) {
    throwIfAborted(input.signal);
    const key = toKey(input);
    return this.objects.has(key) || this.directories.has(key);
  }

  async list(input = {}) {
    throwIfAborted(input.signal);
    const prefix = toKey({ key: input.prefix ?? input.key ?? input.path ?? '' }).replace(/\/+$/, '');
    const recursive = input.recursive === true;
    const limit = Math.max(1, Math.min(10_000, Number(input.limit) || 1000));
    const cursor = Math.max(0, Number(input.cursor) || 0);
    const base = prefix ? `${prefix}/` : '';
    const seenDirectories = new Set();
    const rows = [];
    let scanned = 0;

    for (const [key, object] of this.objects) {
      throwIfAborted(input.signal);
      if (++scanned > this.maxScan) {
        throw tooLarge('Memory listing exceeded the configured scan budget', {
          maxScan: this.maxScan,
          prefix,
        });
      }
      if (prefix && key !== prefix && !key.startsWith(base)) continue;
      if (key === prefix) continue;
      const rest = prefix ? key.slice(base.length) : key;
      if (!recursive && rest.includes('/')) {
        const directoryName = rest.split('/')[0];
        const directoryPath = base + directoryName;
        if (!seenDirectories.has(directoryPath)) {
          seenDirectories.add(directoryPath);
          rows.push({ name: directoryName, path: normalizeVfsPath(`/${directoryPath}`), type: 'dir', size: 0, mtimeMs: null });
        }
        continue;
      }
      rows.push({
        name: key.split('/').pop() || key,
        path: normalizeVfsPath(`/${key}`),
        type: 'file',
        size: object.size,
        mtimeMs: object.mtimeMs,
        contentType: object.contentType,
        etag: object.etag,
      });
    }

    rows.sort((left, right) => left.path.localeCompare(right.path));
    const items = rows.slice(cursor, cursor + limit);
    const nextCursor = cursor + limit < rows.length ? cursor + limit : null;
    return { items, nextCursor, truncated: nextCursor !== null };
  }

  async copy(input = {}) {
    this._assertWritable();
    throwIfAborted(input.signal);
    const sourceKey = normalizeObjectKey(input.srcKey ?? input.srcPath);
    const destinationKey = normalizeObjectKey(input.dstKey ?? input.dstPath);
    const source = this.objects.get(sourceKey);
    if (!source) throw notFound('Memory source not found', { key: sourceKey });
    const destination = this.objects.get(destinationKey);
    if (!input.overwrite && destination) throw conflict('Memory destination exists', { key: destinationKey });
    this._reserve(source.size - (destination?.size || 0), destinationKey);
    const body = Buffer.from(source.body);
    this._rememberParents(destinationKey);
    const record = { ...source, body, metadata: structuredCloneSafe(source.metadata), etag: etag(body), mtimeMs: nowMs() };
    this.objects.set(destinationKey, record);
    return { ok: 1, size: body.length, etag: record.etag };
  }

  async move(input = {}) {
    this._assertWritable();
    throwIfAborted(input.signal);
    const sourceKey = normalizeObjectKey(input.srcKey ?? input.srcPath);
    const destinationKey = normalizeObjectKey(input.dstKey ?? input.dstPath);
    if (sourceKey === destinationKey) return { ok: 1, size: this.objects.get(sourceKey)?.size || 0 };
    const copied = await this.copy(input);
    const source = this.objects.get(sourceKey);
    this.objects.delete(sourceKey);
    this.usedBytes = Math.max(0, this.usedBytes - (source?.size || 0));
    return copied;
  }

  health() {
    return {
      ok: true,
      state: this.readOnly ? 'read-only' : 'ready',
      readOnly: this.readOnly,
      objects: this.objects.size,
      directories: this.directories.size,
      usedBytes: this.usedBytes,
      maxTotalBytes: this.maxTotalBytes || null,
    };
  }

  _reserve(delta, key) {
    const change = Number(delta) || 0;
    if (change <= 0) {
      this.usedBytes = Math.max(0, this.usedBytes + change);
      return;
    }
    if (this.maxTotalBytes > 0 && this.usedBytes + change > this.maxTotalBytes) {
      throw tooLarge('Memory mount byte budget exceeded', {
        key,
        usedBytes: this.usedBytes,
        requestedBytes: change,
        maxTotalBytes: this.maxTotalBytes,
      });
    }
    this.usedBytes += change;
  }

  _rememberParents(key) {
    const parts = normalizeObjectKey(key).split('/').filter(Boolean);
    let current = '';
    for (let index = 0; index < parts.length - 1; index++) {
      current = current ? `${current}/${parts[index]}` : parts[index];
      this.directories.add(current);
    }
  }

  _assertWritable() {
    if (this.readOnly) throw readOnly('Memory mount is read-only');
  }
}

function structuredCloneSafe(value) {
  try { return structuredClone(value); }
  catch { return JSON.parse(JSON.stringify(value || {})); }
}
```

## Change 14: `src/fs/src/fs/drivers/S3CompatibleDriver.js`

**File**: `src/fs/src/fs/drivers/S3CompatibleDriver.js`

**Anchor**: Locate this exact line or block:

```js
'use strict';

import { S3Driver } from './S3Driver.js';

const PROVIDER_ALIASES = Object.freeze({
  aws: 'aws',
  s3: 'aws',

  spaces: 'digitalocean',
  do: 'digitalocean',
  'do-spaces': 'digitalocean',
  digitalocean: 'digitalocean',
  digitaloceanspaces: 'digitalocean',
  'digitalocean-spaces': 'digitalocean',
  'digital-ocean': 'digitalocean',
  'digital-ocean-spaces': 'digitalocean',

  r2: 'cloudflare-r2',
  cloudflare: 'cloudflare-r2',
  'cloudflare-r2': 'cloudflare-r2',

  wasabi: 'wasabi',

  b2: 'backblaze-b2',
  backblaze: 'backblaze-b2',
  'backblaze-b2': 'backblaze-b2',

  minio: 'minio',
  ceph: 'ceph',
  radosgw: 'ceph',
  garage: 'garage',
  seaweedfs: 'seaweedfs',

  linode: 'linode',
  akamai: 'linode',
  'linode-objects': 'linode',
  'linode-object-storage': 'linode',

  vultr: 'vultr',
  'vultr-objects': 'vultr',

  scaleway: 'scaleway',
  scw: 'scaleway',
  'scaleway-objects': 'scaleway',

  oracle: 'oracle',
  oci: 'oracle',

  'google-s3': 'google-s3',
  'gcs-s3': 'google-s3',
  'google-hmac': 'google-s3',
});

const DEFAULT_REGION = 'us-east-1';

function firstDefined(...values) {
  for (const value of values) {
    if (value !== undefined && value !== null && value !== '') return value;
  }
  return undefined;
}

function lower(value, fallback = '') {
  const s = String(value ?? fallback).trim().toLowerCase();
  return s || fallback;
}

function normalizeProvider(value) {
  const raw = lower(value, 's3');
  return PROVIDER_ALIASES[raw] || raw;
}

function cleanEndpoint(value) {
  if (value == null || value === '') return null;
  return String(value).trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
}

function inferProtocol(options = {}) {
  if (options.protocol) return String(options.protocol).replace(/:$/, '').toLowerCase();
  if (options.scheme) return String(options.scheme).replace(/:$/, '').toLowerCase();
  const endpoint = String(options.endpoint || options.endpointUrl || options.endpoint_url || options.host || '').trim();
  const match = /^(https?):\/\//i.exec(endpoint);
  if (match) return match[1].toLowerCase();
  return options.secure === false ? 'http' : 'https';
}

function inferCredentials(options = {}) {
  const credentials = options.credentials || {};
  return {
    accessKeyId: firstDefined(
      credentials.accessKeyId,
      credentials.access_key_id,
      credentials.key,
      options.accessKeyId,
      options.access_key_id,
      options.key,
      options.keyId,
    ),
    secretAccessKey: firstDefined(
      credentials.secretAccessKey,
      credentials.secret_access_key,
      credentials.secret,
      options.secretAccessKey,
      options.secret_access_key,
      options.secret,
    ),
    sessionToken: firstDefined(
      credentials.sessionToken,
      credentials.session_token,
      options.sessionToken,
      options.session_token,
    ),
  };
}

function required(name, value, provider) {
  if (value === undefined || value === null || value === '') {
    throw new Error(`[RNFS:S3CompatibleDriver] ${name} is required for provider '${provider}'`);
  }
  return value;
}

function defaultRegion(provider, options = {}) {
  const region = firstDefined(options.region, options.location, options.locationConstraint, options.location_constraint);
  if (region) return String(region);
  if (provider === 'cloudflare-r2') return 'auto';
  if (provider === 'google-s3') return 'auto';
  return DEFAULT_REGION;
}

function endpointForProvider(provider, options = {}, region = DEFAULT_REGION) {
  const explicit = cleanEndpoint(options.endpoint || options.endpointUrl || options.endpoint_url || options.host);
  if (explicit) return explicit;

  switch (provider) {
    case 'aws':
      return `s3.${region}.amazonaws.com`;
    case 'digitalocean':
      return `${required('region', region, provider)}.digitaloceanspaces.com`;
    case 'cloudflare-r2': {
      const accountId = required('accountId', options.accountId || options.account_id || options.account, provider);
      return `${accountId}.r2.cloudflarestorage.com`;
    }
    case 'wasabi':
      return `s3.${required('region', region, provider)}.wasabisys.com`;
    case 'backblaze-b2':
      return `s3.${required('region', region, provider)}.backblazeb2.com`;
    case 'linode':
      return `${required('region', region, provider)}.linodeobjects.com`;
    case 'vultr':
      return `${required('region', region, provider)}.vultrobjects.com`;
    case 'scaleway':
      return `s3.${required('region', region, provider)}.scw.cloud`;
    case 'oracle': {
      const namespace = required('namespace', options.namespace || options.tenancyNamespace || options.tenancy_namespace, provider);
      return `${namespace}.compat.objectstorage.${required('region', region, provider)}.oraclecloud.com`;
    }
    case 'google-s3':
      return 'storage.googleapis.com';
    case 'minio':
    case 'ceph':
    case 'garage':
    case 'seaweedfs':
      throw new Error(`[RNFS:S3CompatibleDriver] endpoint is required for provider '${provider}'`);
    default:
      throw new Error(`[RNFS:S3CompatibleDriver] Unknown S3-compatible provider '${provider}'. Provide endpoint or add a provider preset.`);
  }
}

function defaultForcePathStyle(provider, options = {}) {
  if (typeof options.forcePathStyle === 'boolean') return options.forcePathStyle;
  if (typeof options.pathStyle === 'boolean') return options.pathStyle;
  if (typeof options.path_style === 'boolean') return options.path_style;

  switch (provider) {
    case 'cloudflare-r2':
    case 'backblaze-b2':
    case 'minio':
    case 'ceph':
    case 'garage':
    case 'seaweedfs':
    case 'oracle':
    case 'google-s3':
      return true;
    default:
      return false;
  }
}

function displayName(provider) {
  return provider.replace(/(^|-)([a-z])/g, (_, dash, ch) => `${dash}${ch.toUpperCase()}`);
}

export function normalizeS3CompatibleOptions(options = {}) {
  const provider = normalizeProvider(options.provider || options.driver || options.type || 's3');
  const region = defaultRegion(provider, options);
  const endpoint = endpointForProvider(provider, options, region);
  const protocol = inferProtocol(options);
  const forcePathStyle = defaultForcePathStyle(provider, options);
  const credentials = inferCredentials(options);
  return { ...options, provider, region, endpoint, protocol, forcePathStyle, credentials };
}

export function resolveS3CompatibleProvider(options = {}) {
  const normalized = normalizeS3CompatibleOptions(options);
  return {
    provider: normalized.provider,
    region: normalized.region,
    endpoint: normalized.endpoint,
    protocol: normalized.protocol,
    forcePathStyle: normalized.forcePathStyle,
  };
}

/**
 * S3-compatible provider adapter.
 *
 * Provider drivers stay tiny: they normalize provider endpoints and then use
 * the core S3Driver for SigV4 signing, reads, writes, lists, copies, and multipart.
 */
export class S3CompatibleDriver extends S3Driver {
  constructor(options = {}) {
    const cfg = normalizeS3CompatibleOptions(options);
    if (!cfg.credentials.accessKeyId || !cfg.credentials.secretAccessKey) {
      throw new Error(`[RNFS:S3CompatibleDriver] accessKeyId and secretAccessKey are required for provider '${cfg.provider}'`);
    }

    super({
      ...options,
      provider: cfg.provider,
      region: cfg.region,
      endpoint: cfg.endpoint,
      protocol: cfg.protocol,
      forcePathStyle: cfg.forcePathStyle,
      bucket: required('bucket', options.bucket, cfg.provider),
      credentials: cfg.credentials,
      name: options.name || `${displayName(cfg.provider)}Driver`,
    });

    this.provider = cfg.provider;
    this.providerEndpoint = cfg.endpoint;
  }

  describe() {
    return {
      driver: 's3-compatible',
      provider: this.provider,
      bucket: this.bucket,
      region: this.region,
      endpoint: this.endpoint,
      protocol: this.protocol,
      forcePathStyle: this.forcePathStyle,
      readOnly: this.readOnly,
      capabilities: [...this.capabilities],
    };
  }
}

export function createS3CompatibleDriver(options = {}) {
  return new S3CompatibleDriver(options);
}

function withProvider(provider, options = {}) {
  return { ...options, provider };
}

export class DigitalOceanSpacesDriver extends S3CompatibleDriver {
  constructor(options = {}) { super(withProvider('digitalocean', options)); }
}
export class CloudflareR2Driver extends S3CompatibleDriver {
  constructor(options = {}) { super(withProvider('cloudflare-r2', options)); }
}
export class WasabiDriver extends S3CompatibleDriver {
  constructor(options = {}) { super(withProvider('wasabi', options)); }
}
export class BackblazeB2Driver extends S3CompatibleDriver {
  constructor(options = {}) { super(withProvider('backblaze-b2', options)); }
}
export class LinodeObjectStorageDriver extends S3CompatibleDriver {
  constructor(options = {}) { super(withProvider('linode', options)); }
}
export class VultrObjectStorageDriver extends S3CompatibleDriver {
  constructor(options = {}) { super(withProvider('vultr', options)); }
}
export class ScalewayObjectStorageDriver extends S3CompatibleDriver {
  constructor(options = {}) { super(withProvider('scaleway', options)); }
}
export class MinioDriver extends S3CompatibleDriver {
  constructor(options = {}) { super(withProvider('minio', options)); }
}
export class CephObjectStorageDriver extends S3CompatibleDriver {
  constructor(options = {}) { super(withProvider('ceph', options)); }
}
```

**Action**: Replace it with:

**Payload**:

```js
'use strict';

import { S3Driver } from './S3Driver.js';

const PROVIDER_ALIASES = Object.freeze({
  aws: 'aws',
  s3: 'aws',

  spaces: 'digitalocean',
  do: 'digitalocean',
  'do-spaces': 'digitalocean',
  digitalocean: 'digitalocean',
  digitaloceanspaces: 'digitalocean',
  'digitalocean-spaces': 'digitalocean',
  'digital-ocean': 'digitalocean',
  'digital-ocean-spaces': 'digitalocean',

  r2: 'cloudflare-r2',
  cloudflare: 'cloudflare-r2',
  'cloudflare-r2': 'cloudflare-r2',

  wasabi: 'wasabi',

  b2: 'backblaze-b2',
  backblaze: 'backblaze-b2',
  'backblaze-b2': 'backblaze-b2',

  minio: 'minio',
  ceph: 'ceph',
  radosgw: 'ceph',
  garage: 'garage',
  seaweedfs: 'seaweedfs',

  linode: 'linode',
  akamai: 'linode',
  'linode-objects': 'linode',
  'linode-object-storage': 'linode',

  vultr: 'vultr',
  'vultr-objects': 'vultr',

  scaleway: 'scaleway',
  scw: 'scaleway',
  'scaleway-objects': 'scaleway',

  oracle: 'oracle',
  oci: 'oracle',

  'google-s3': 'google-s3',
  'gcs-s3': 'google-s3',
  'google-hmac': 'google-s3',
});

const DEFAULT_REGION = 'us-east-1';

function firstDefined(...values) {
  for (const value of values) {
    if (value !== undefined && value !== null && value !== '') return value;
  }
  return undefined;
}

function lower(value, fallback = '') {
  const s = String(value ?? fallback).trim().toLowerCase();
  return s || fallback;
}

function normalizeProvider(value) {
  const raw = lower(value, 's3');
  return PROVIDER_ALIASES[raw] || raw;
}

function cleanEndpoint(value) {
  if (value == null || value === '') return null;
  return String(value).trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
}

function inferProtocol(options = {}) {
  if (options.protocol) return String(options.protocol).replace(/:$/, '').toLowerCase();
  if (options.scheme) return String(options.scheme).replace(/:$/, '').toLowerCase();
  const endpoint = String(options.endpoint || options.endpointUrl || options.endpoint_url || options.host || '').trim();
  const match = /^(https?):\/\//i.exec(endpoint);
  if (match) return match[1].toLowerCase();
  return options.secure === false ? 'http' : 'https';
}

function inferCredentials(options = {}) {
  const credentials = options.credentials || {};
  return {
    accessKeyId: firstDefined(
      credentials.accessKeyId,
      credentials.access_key_id,
      credentials.key,
      options.accessKeyId,
      options.access_key_id,
      options.key,
      options.keyId,
    ),
    secretAccessKey: firstDefined(
      credentials.secretAccessKey,
      credentials.secret_access_key,
      credentials.secret,
      options.secretAccessKey,
      options.secret_access_key,
      options.secret,
    ),
    sessionToken: firstDefined(
      credentials.sessionToken,
      credentials.session_token,
      options.sessionToken,
      options.session_token,
    ),
  };
}

function required(name, value, provider) {
  if (value === undefined || value === null || value === '') {
    throw new Error(`[RNFS:S3CompatibleDriver] ${name} is required for provider '${provider}'`);
  }
  return value;
}

function defaultRegion(provider, options = {}) {
  const region = firstDefined(options.region, options.location, options.locationConstraint, options.location_constraint);
  if (region) return String(region);
  if (provider === 'cloudflare-r2') return 'auto';
  if (provider === 'google-s3') return 'auto';
  return DEFAULT_REGION;
}

function endpointForProvider(provider, options = {}, region = DEFAULT_REGION) {
  const explicit = cleanEndpoint(options.endpoint || options.endpointUrl || options.endpoint_url || options.host);
  if (explicit) return explicit;

  switch (provider) {
    case 'aws':
      return `s3.${region}.amazonaws.com`;
    case 'digitalocean':
      return `${required('region', region, provider)}.digitaloceanspaces.com`;
    case 'cloudflare-r2': {
      const accountId = required('accountId', options.accountId || options.account_id || options.account, provider);
      return `${accountId}.r2.cloudflarestorage.com`;
    }
    case 'wasabi':
      return `s3.${required('region', region, provider)}.wasabisys.com`;
    case 'backblaze-b2':
      return `s3.${required('region', region, provider)}.backblazeb2.com`;
    case 'linode':
      return `${required('region', region, provider)}.linodeobjects.com`;
    case 'vultr':
      return `${required('region', region, provider)}.vultrobjects.com`;
    case 'scaleway':
      return `s3.${required('region', region, provider)}.scw.cloud`;
    case 'oracle': {
      const namespace = required('namespace', options.namespace || options.tenancyNamespace || options.tenancy_namespace, provider);
      return `${namespace}.compat.objectstorage.${required('region', region, provider)}.oraclecloud.com`;
    }
    case 'google-s3':
      return 'storage.googleapis.com';
    case 'minio':
    case 'ceph':
    case 'garage':
    case 'seaweedfs':
      throw new Error(`[RNFS:S3CompatibleDriver] endpoint is required for provider '${provider}'`);
    default:
      throw new Error(`[RNFS:S3CompatibleDriver] Unknown S3-compatible provider '${provider}'. Provide endpoint or add a provider preset.`);
  }
}

function defaultForcePathStyle(provider, options = {}) {
  if (typeof options.forcePathStyle === 'boolean') return options.forcePathStyle;
  if (typeof options.pathStyle === 'boolean') return options.pathStyle;
  if (typeof options.path_style === 'boolean') return options.path_style;

  switch (provider) {
    case 'cloudflare-r2':
    case 'backblaze-b2':
    case 'minio':
    case 'ceph':
    case 'garage':
    case 'seaweedfs':
    case 'oracle':
    case 'google-s3':
      return true;
    default:
      return false;
  }
}

function displayName(provider) {
  return provider.replace(/(^|-)([a-z])/g, (_, dash, ch) => `${dash}${ch.toUpperCase()}`);
}

export function normalizeS3CompatibleOptions(options = {}) {
  const provider = normalizeProvider(options.provider || options.driver || options.type || 's3');
  const region = defaultRegion(provider, options);
  const endpoint = endpointForProvider(provider, options, region);
  const protocol = inferProtocol(options);
  const forcePathStyle = defaultForcePathStyle(provider, options);
  const credentials = inferCredentials(options);
  return { ...options, provider, region, endpoint, protocol, forcePathStyle, credentials };
}

export function resolveS3CompatibleProvider(options = {}) {
  const normalized = normalizeS3CompatibleOptions(options);
  return {
    provider: normalized.provider,
    region: normalized.region,
    endpoint: normalized.endpoint,
    protocol: normalized.protocol,
    forcePathStyle: normalized.forcePathStyle,
  };
}

/**
 * S3-compatible provider adapter.
 *
 * Provider drivers stay tiny: they normalize provider endpoints and then use
 * the core S3Driver for SigV4 signing, reads, writes, lists, copies, and multipart.
 */
export class S3CompatibleDriver extends S3Driver {
  constructor(options = {}) {
    const cfg = normalizeS3CompatibleOptions(options);
    if (!cfg.credentials.accessKeyId || !cfg.credentials.secretAccessKey) {
      throw new Error(`[RNFS:S3CompatibleDriver] accessKeyId and secretAccessKey are required for provider '${cfg.provider}'`);
    }

    super({
      ...options,
      provider: cfg.provider,
      region: cfg.region,
      endpoint: cfg.endpoint,
      protocol: cfg.protocol,
      forcePathStyle: cfg.forcePathStyle,
      bucket: required('bucket', options.bucket, cfg.provider),
      credentials: cfg.credentials,
      name: options.name || `${displayName(cfg.provider)}Driver`,
    });

    this.provider = cfg.provider;
    this.providerEndpoint = cfg.endpoint;
  }

  describe() {
    return Object.freeze({
      ...super.describe(),
      driver: 's3-compatible',
      provider: this.provider,
      bucket: this.bucket,
      region: this.region,
      endpoint: this.endpoint,
      protocol: this.protocol,
      forcePathStyle: this.forcePathStyle,
    });
  }
}

export function createS3CompatibleDriver(options = {}) {
  return new S3CompatibleDriver(options);
}

function withProvider(provider, options = {}) {
  return { ...options, provider };
}

export class DigitalOceanSpacesDriver extends S3CompatibleDriver {
  constructor(options = {}) { super(withProvider('digitalocean', options)); }
}
export class CloudflareR2Driver extends S3CompatibleDriver {
  constructor(options = {}) { super(withProvider('cloudflare-r2', options)); }
}
export class WasabiDriver extends S3CompatibleDriver {
  constructor(options = {}) { super(withProvider('wasabi', options)); }
}
export class BackblazeB2Driver extends S3CompatibleDriver {
  constructor(options = {}) { super(withProvider('backblaze-b2', options)); }
}
export class LinodeObjectStorageDriver extends S3CompatibleDriver {
  constructor(options = {}) { super(withProvider('linode', options)); }
}
export class VultrObjectStorageDriver extends S3CompatibleDriver {
  constructor(options = {}) { super(withProvider('vultr', options)); }
}
export class ScalewayObjectStorageDriver extends S3CompatibleDriver {
  constructor(options = {}) { super(withProvider('scaleway', options)); }
}
export class MinioDriver extends S3CompatibleDriver {
  constructor(options = {}) { super(withProvider('minio', options)); }
}
export class CephObjectStorageDriver extends S3CompatibleDriver {
  constructor(options = {}) { super(withProvider('ceph', options)); }
}
```

## Change 15: `src/fs/src/fs/drivers/S3Driver.js`

**File**: `src/fs/src/fs/drivers/S3Driver.js`

**Anchor**: Locate this exact line or block:

```js
'use strict';

import crypto from 'node:crypto';
import { Readable } from 'node:stream';
import { BaseDriver } from './BaseDriver.js';
import { HttpClient } from '../http/HttpClient.js';
import { normalizeObjectKey } from '../utils/path.js';
import { drainStream } from '../utils/stream.js';
import { parseObjectListXml, textBetween, escapeXml } from '../utils/xml.js';
import { notFound, RNFSError, readOnly, badRequest } from '../errors.js';

const SERVICE = 's3';
const EMPTY_SHA256 = crypto.createHash('sha256').update('').digest('hex');

function amzDate(date = new Date()) {
  return date.toISOString().replace(/[:-]|\.\d{3}/g, '');
}
function dateStamp(date = new Date()) {
  return date.toISOString().slice(0, 10).replace(/-/g, '');
}
function hmac(key, data, enc) {
  return crypto.createHmac('sha256', key).update(data).digest(enc);
}
function sha256Hex(data) {
  return crypto.createHash('sha256').update(data).digest('hex');
}
function signingKey(secretAccessKey, date, region) {
  const kDate = hmac(Buffer.from('AWS4' + secretAccessKey), date);
  const kRegion = hmac(kDate, region);
  const kService = hmac(kRegion, SERVICE);
  return hmac(kService, 'aws4_request');
}
function pct(s) {
  return encodeURIComponent(String(s)).replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());
}
function canonicalQuery(params) {
  const entries = [];
  for (const [k, v] of params.entries()) entries.push([pct(k), pct(v)]);
  entries.sort((a, b) => a[0] === b[0] ? a[1].localeCompare(b[1]) : a[0].localeCompare(b[0]));
  return entries.map(([k, v]) => `${k}=${v}`).join('&');
}
function canonicalHeaders(headers) {
  const pairs = Object.entries(headers)
    .filter(([, v]) => v !== undefined && v !== null)
    .map(([k, v]) => [k.toLowerCase(), String(v).trim().replace(/\s+/g, ' ')]);
  pairs.sort((a, b) => a[0].localeCompare(b[0]));
  return {
    canonical: pairs.map(([k, v]) => `${k}:${v}\n`).join(''),
    signed: pairs.map(([k]) => k).join(';'),
  };
}
function xmlCompleteMultipart(parts) {
  const body = ['<CompleteMultipartUpload>'];
  for (const part of parts.slice().sort((a, b) => Number(a.partNumber) - Number(b.partNumber))) {
    body.push(`<Part><PartNumber>${Number(part.partNumber)}</PartNumber><ETag>${escapeXml(part.etag || part.ETag)}</ETag></Part>`);
  }
  body.push('</CompleteMultipartUpload>');
  return body.join('');
}

export class S3Driver extends BaseDriver {
  constructor(options = {}) {
    super({ ...options, capabilities: ['read', 'write', 'remove', 'stat', 'exists', 'list', 'presign', 'multipart', 'copy'] });
    if (!options.bucket || !options.region || !options.credentials) throw new Error('[RNFS:S3Driver] bucket, region, and credentials are required');
    this.bucket = options.bucket;
    this.region = options.region;
    const endpointRaw = String(options.endpoint || `s3.${this.region}.amazonaws.com`).trim();
    const protocolMatch = /^(https?):\/\//i.exec(endpointRaw);
    this.protocol = (options.protocol || (protocolMatch ? protocolMatch[1] : (options.secure === false ? 'http' : 'https'))).replace(/:$/, '');
    this.endpoint = endpointRaw.replace(/^https?:\/\//i, '').replace(/\/+$/, '');
    this.forcePathStyle = options.forcePathStyle === true;
    this.accessKeyId = options.credentials.accessKeyId;
    this.secretAccessKey = options.credentials.secretAccessKey;
    this.sessionToken = options.credentials.sessionToken || null;
    this.readOnly = options.readOnly === true;
    this.http = options.http || new HttpClient(options.http || {});
  }

  _hostAndUri(key = '') {
    const clean = normalizeObjectKey(key);
    if (this.forcePathStyle || /^https?:\/\//.test(this.endpoint)) {
      const host = this.endpoint.replace(/^https?:\/\//, '').replace(/\/+$/, '');
      return { host, uri: `/${pct(this.bucket)}${clean ? '/' + clean.split('/').map(pct).join('/') : ''}` };
    }
    const host = `${this.bucket}.${this.endpoint}`;
    return { host, uri: clean ? '/' + clean.split('/').map(pct).join('/') : '/' };
  }

  _url(host, uri, query = new URLSearchParams()) {
    const qs = query.toString();
    return `${this.protocol}://${host}${uri}${qs ? '?' + qs : ''}`;
  }

  _signedHeaders(method, uri, query, headers = {}, payloadHash = 'UNSIGNED-PAYLOAD') {
    const now = new Date();
    const amz = amzDate(now);
    const date = dateStamp(now);
    const h = { ...headers, 'x-amz-date': amz, 'x-amz-content-sha256': payloadHash };
    if (this.sessionToken) h['x-amz-security-token'] = this.sessionToken;
    const { canonical, signed } = canonicalHeaders(h);
    const canonicalRequest = [method, uri, canonicalQuery(query), canonical, signed, payloadHash].join('\n');
    const credentialScope = `${date}/${this.region}/${SERVICE}/aws4_request`;
    const stringToSign = ['AWS4-HMAC-SHA256', amz, credentialScope, sha256Hex(canonicalRequest)].join('\n');
    const signature = hmac(signingKey(this.secretAccessKey, date, this.region), stringToSign, 'hex');
    h.authorization = `AWS4-HMAC-SHA256 Credential=${this.accessKeyId}/${credentialScope}, SignedHeaders=${signed}, Signature=${signature}`;
    return h;
  }

  presign({ method = 'GET', key = '', expiresIn = 900, headers = {}, query = {} } = {}) {
    const { host, uri } = this._hostAndUri(key);
    const now = new Date();
    const date = dateStamp(now);
    const amz = amzDate(now);
    const q = new URLSearchParams(query);
    const credentialScope = `${date}/${this.region}/${SERVICE}/aws4_request`;
    q.set('X-Amz-Algorithm', 'AWS4-HMAC-SHA256');
    q.set('X-Amz-Credential', `${this.accessKeyId}/${credentialScope}`);
    q.set('X-Amz-Date', amz);
    q.set('X-Amz-Expires', String(Math.max(1, Math.min(604800, Number(expiresIn) || 900))));
    q.set('X-Amz-SignedHeaders', 'host');
    if (this.sessionToken) q.set('X-Amz-Security-Token', this.sessionToken);
    const canonicalRequest = [method, uri, canonicalQuery(q), `host:${host}\n`, 'host', 'UNSIGNED-PAYLOAD'].join('\n');
    const stringToSign = ['AWS4-HMAC-SHA256', amz, credentialScope, sha256Hex(canonicalRequest)].join('\n');
    const signature = hmac(signingKey(this.secretAccessKey, date, this.region), stringToSign, 'hex');
    q.set('X-Amz-Signature', signature);
    return { url: this._url(host, uri, q), headers };
  }

  async read({ key, range = null, signal = undefined } = {}) {
    const { host, uri } = this._hostAndUri(key);
    const q = new URLSearchParams();
    const headers = { host };
    if (range) headers.range = range;
    const signed = this._signedHeaders('GET', uri, q, headers);
    const { res } = await this.http.request({ url: this._url(host, uri, q), method: 'GET', headers: signed, signal, expect: { ok: [200, 206] } });
    return res;
  }

  async write({ key, stream, contentType = 'application/octet-stream', metadata = {}, signal = undefined } = {}) {
    if (this.readOnly) throw readOnly('S3 mount is read-only');
    const { host, uri } = this._hostAndUri(key);
    const q = new URLSearchParams();
    const headers = { host, 'content-type': contentType };
    for (const [k, v] of Object.entries(metadata || {})) {
      if (v != null && /^[a-z0-9_-]+$/i.test(k)) headers[`x-amz-meta-${k.toLowerCase()}`] = String(v);
    }
    const signed = this._signedHeaders('PUT', uri, q, headers);
    const { res, headers: responseHeaders } = await this.http.request({ url: this._url(host, uri, q), method: 'PUT', headers: signed, body: stream, signal, expect: { ok: [200, 201] } });
    await drainStream(res, 0);
    return { ok: 1, etag: String(responseHeaders.etag || '').replace(/^"|"$/g, '') || null };
  }

  async remove({ key, signal = undefined } = {}) {
    if (this.readOnly) throw readOnly('S3 mount is read-only');
    const { host, uri } = this._hostAndUri(key);
    const q = new URLSearchParams();
    const headers = this._signedHeaders('DELETE', uri, q, { host });
    const { res } = await this.http.request({ url: this._url(host, uri, q), method: 'DELETE', headers, signal, expect: { ok: [200, 202, 204] } });
    await drainStream(res, 0);
    return { ok: 1 };
  }

  async stat({ key, signal = undefined } = {}) {
    const { host, uri } = this._hostAndUri(key);
    const q = new URLSearchParams();
    const headers = this._signedHeaders('HEAD', uri, q, { host });
    try {
      const { headers: h } = await this.http.request({ url: this._url(host, uri, q), method: 'HEAD', headers, signal, expect: { ok: [200] } });
      return {
        type: 'file',
        size: Number(h['content-length'] || 0),
        contentType: h['content-type'] || null,
        etag: String(h.etag || '').replace(/^"|"$/g, '') || null,
        lastModified: h['last-modified'] || null,
        metadata: Object.fromEntries(Object.entries(h).filter(([k]) => k.startsWith('x-amz-meta-')).map(([k, v]) => [k.slice(11), v])),
      };
    } catch (err) {
      if (err?.status === 404 || err?.details?.statusCode === 404) throw notFound('S3 object not found', { key });
      throw err;
    }
  }

  async exists({ key, signal = undefined } = {}) {
    try { await this.stat({ key, signal }); return true; } catch (err) { if (err?.code === 'RNFS_NOT_FOUND' || err?.status === 404) return false; throw err; }
  }

  async list({ prefix = '', delimiter = '/', limit = 1000, cursor = null, signal = undefined } = {}) {
    const { host, uri } = this._hostAndUri('');
    const q = new URLSearchParams();
    q.set('list-type', '2');
    if (prefix) q.set('prefix', normalizeObjectKey(prefix));
    if (delimiter) q.set('delimiter', delimiter);
    q.set('max-keys', String(Math.max(1, Math.min(1000, Number(limit) || 1000))));
    if (cursor) q.set('continuation-token', String(cursor));
    const headers = this._signedHeaders('GET', uri, q, { host });
    const { res } = await this.http.request({ url: this._url(host, uri, q), method: 'GET', headers, signal, expect: { ok: [200] } });
    const xml = (await drainStream(res, 2 * 1024 * 1024)).toString('utf8');
    return parseObjectListXml(xml);
  }

  async copy({ srcKey, dstKey, contentType = undefined, signal = undefined } = {}) {
    if (this.readOnly) throw readOnly('S3 mount is read-only');
    const { host, uri } = this._hostAndUri(dstKey);
    const q = new URLSearchParams();
    const source = `/${this.bucket}/${normalizeObjectKey(srcKey).split('/').map(pct).join('/')}`;
    const headers = { host, 'x-amz-copy-source': source };
    if (contentType) headers['content-type'] = contentType;
    const signed = this._signedHeaders('PUT', uri, q, headers);
    const { res } = await this.http.request({ url: this._url(host, uri, q), method: 'PUT', headers: signed, signal, expect: { ok: [200] } });
    const xml = (await drainStream(res, 1024 * 1024)).toString('utf8');
    return { ok: 1, etag: textBetween(xml, 'ETag').replace(/^"|"$/g, '') || null };
  }

  async createMultipart({ key, contentType = 'application/octet-stream', signal = undefined } = {}) {
    if (this.readOnly) throw readOnly('S3 mount is read-only');
    const { host, uri } = this._hostAndUri(key);
    const q = new URLSearchParams([['uploads', '']]);
    const headers = this._signedHeaders('POST', uri, q, { host, 'content-type': contentType }, EMPTY_SHA256);
    const { res } = await this.http.request({ url: this._url(host, uri, q), method: 'POST', headers, signal, expect: { ok: [200] } });
    const xml = (await drainStream(res, 1024 * 1024)).toString('utf8');
    const uploadId = textBetween(xml, 'UploadId');
    if (!uploadId) throw new RNFSError('S3 did not return UploadId', { code: 'RNFS_S3_MULTIPART' });
    return { uploadId, key: normalizeObjectKey(key) };
  }

  async uploadPart({ key, uploadId, partNumber, stream, signal = undefined } = {}) {
    if (this.readOnly) throw readOnly('S3 mount is read-only');
    const n = Number(partNumber);
    if (!Number.isInteger(n) || n < 1 || n > 10000) throw badRequest('S3 partNumber must be between 1 and 10000');
    const { host, uri } = this._hostAndUri(key);
    const q = new URLSearchParams([['partNumber', String(n)], ['uploadId', String(uploadId)]]);
    const headers = this._signedHeaders('PUT', uri, q, { host });
    const { res, headers: h } = await this.http.request({ url: this._url(host, uri, q), method: 'PUT', headers, body: stream, signal, expect: { ok: [200] } });
    await drainStream(res, 0);
    return { partNumber: n, etag: String(h.etag || '').replace(/^"|"$/g, '') };
  }

  async completeMultipart({ key, uploadId, parts, signal = undefined } = {}) {
    if (this.readOnly) throw readOnly('S3 mount is read-only');
    if (!Array.isArray(parts) || parts.length === 0) throw badRequest('S3 completeMultipart requires parts');
    const body = xmlCompleteMultipart(parts);
    const bodyHash = sha256Hex(body);
    const { host, uri } = this._hostAndUri(key);
    const q = new URLSearchParams([['uploadId', String(uploadId)]]);
    const headers = this._signedHeaders('POST', uri, q, { host, 'content-type': 'application/xml', 'content-length': Buffer.byteLength(body) }, bodyHash);
    const { res } = await this.http.request({ url: this._url(host, uri, q), method: 'POST', headers, body: Readable.from([body]), signal, expect: { ok: [200] } });
    const xml = (await drainStream(res, 1024 * 1024)).toString('utf8');
    return { ok: 1, etag: textBetween(xml, 'ETag').replace(/^"|"$/g, '') || null };
  }

  async abortMultipart({ key, uploadId, signal = undefined } = {}) {
    if (this.readOnly) throw readOnly('S3 mount is read-only');
    const { host, uri } = this._hostAndUri(key);
    const q = new URLSearchParams([['uploadId', String(uploadId)]]);
    const headers = this._signedHeaders('DELETE', uri, q, { host });
    const { res } = await this.http.request({ url: this._url(host, uri, q), method: 'DELETE', headers, signal, expect: { ok: [200, 202, 204] } });
    await drainStream(res, 0);
    return { ok: 1 };
  }
}
```

**Action**: Replace it with:

**Payload**:

```js
'use strict';

import crypto from 'node:crypto';
import { Readable } from 'node:stream';
import { BaseDriver } from './BaseDriver.js';
import { HttpClient } from '../http/HttpClient.js';
import { normalizeObjectKey } from '../utils/path.js';
import { drainStream, readStreamBuffer } from '../utils/stream.js';
import { assertSafeXml, parseObjectListXml, textBetween, escapeXml } from '../utils/xml.js';
import { notFound, RNFSError, readOnly, badRequest } from '../errors.js';

const SERVICE = 's3';
const EMPTY_SHA256 = crypto.createHash('sha256').update('').digest('hex');

function amzDate(date = new Date()) { return date.toISOString().replace(/[:-]|\.\d{3}/g, ''); }
function dateStamp(date = new Date()) { return date.toISOString().slice(0, 10).replace(/-/g, ''); }
function hmac(key, data, encoding) { return crypto.createHmac('sha256', key).update(data).digest(encoding); }
function sha256Hex(data) { return crypto.createHash('sha256').update(data).digest('hex'); }
function signingKey(secretAccessKey, date, region) {
  const dateKey = hmac(Buffer.from(`AWS4${secretAccessKey}`), date);
  const regionKey = hmac(dateKey, region);
  const serviceKey = hmac(regionKey, SERVICE);
  return hmac(serviceKey, 'aws4_request');
}
function pct(value) { return encodeURIComponent(String(value)).replace(/[!'()*]/g, (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`); }
function canonicalQuery(params) {
  const entries = [];
  for (const [key, value] of params.entries()) entries.push([pct(key), pct(value)]);
  entries.sort((left, right) => left[0] === right[0] ? left[1].localeCompare(right[1]) : left[0].localeCompare(right[0]));
  return entries.map(([key, value]) => `${key}=${value}`).join('&');
}
function canonicalHeaders(headers) {
  const pairs = Object.entries(headers)
    .filter(([, value]) => value !== undefined && value !== null)
    .map(([key, value]) => [key.toLowerCase(), String(value).trim().replace(/\s+/g, ' ')])
    .sort((left, right) => left[0].localeCompare(right[0]));
  return {
    canonical: pairs.map(([key, value]) => `${key}:${value}\n`).join(''),
    signed: pairs.map(([key]) => key).join(';'),
  };
}
function xmlCompleteMultipart(parts) {
  const body = ['<CompleteMultipartUpload>'];
  for (const part of parts.slice().sort((left, right) => Number(left.partNumber) - Number(right.partNumber))) {
    body.push(`<Part><PartNumber>${Number(part.partNumber)}</PartNumber><ETag>${escapeXml(part.etag || part.ETag)}</ETag></Part>`);
  }
  body.push('</CompleteMultipartUpload>');
  return body.join('');
}
function assertS3XmlSuccess(xml, operation) {
  assertSafeXml(xml, { maxBytes: 2 * 1024 * 1024 });
  if (!/<Error(?:\s|>)/i.test(xml)) return;
  const code = textBetween(xml, 'Code') || 'S3Error';
  const message = textBetween(xml, 'Message') || `S3 ${operation} failed`;
  throw new RNFSError(message, {
    code: `RNFS_S3_${String(code).replace(/[^a-z0-9]+/gi, '_').toUpperCase()}`,
    status: 502,
    details: { providerCode: code, operation },
  });
}

export class S3Driver extends BaseDriver {
  constructor(options = {}) {
    super({
      ...options,
      name: options.name || 'S3Driver',
      capabilities: [
        'read', 'range.read', 'write', 'remove', 'stat', 'exists', 'list',
        'presign', 'multipart', 'copy', 'copy.serverSide', 'conditional.read',
        'conditional.write', 'metadata.native', 'checksum',
      ],
      capabilityDetails: {
        read: { consistency: 'strong-per-key', atomicity: 'object-version' },
        'range.read': { range: 'single-byte-range' },
        write: { consistency: 'strong-per-key', atomicity: 'whole-object' },
        copy: { implementation: 'native', atomicity: 'destination-object-only' },
        move: { supported: false },
        list: { cursor: 'opaque-continuation-token', consistency: 'provider-defined' },
        multipart: { atomicity: 'visible-on-complete', notes: 'Parts remain provider-owned until complete or abort.' },
        checksum: { checksum: 'provider headers; ETag is not universally a content hash' },
      },
    });
    const credentials = options.credentials || options;
    if (!options.bucket || !options.region || !credentials.accessKeyId || !credentials.secretAccessKey) {
      throw new Error('[RNFS:S3Driver] bucket, region, accessKeyId, and secretAccessKey are required');
    }
    this.bucket = options.bucket;
    this.region = options.region;
    const endpointRaw = String(options.endpoint || `s3.${this.region}.amazonaws.com`).trim();
    const protocolMatch = /^(https?):\/\//i.exec(endpointRaw);
    this.protocol = (options.protocol || (protocolMatch ? protocolMatch[1] : (options.secure === false ? 'http' : 'https'))).replace(/:$/, '');
    this.endpoint = endpointRaw.replace(/^https?:\/\//i, '').replace(/\/+$/, '');
    this.forcePathStyle = options.forcePathStyle === true;
    this.accessKeyId = credentials.accessKeyId;
    this.secretAccessKey = credentials.secretAccessKey;
    this.sessionToken = credentials.sessionToken || null;
    this.readOnly = options.readOnly === true;
    this.requireContentLength = options.requireContentLength === true;
    this._ownsHttp = !options.http || typeof options.http.request !== 'function';
    this.http = this._ownsHttp ? new HttpClient({
      ...(options.httpOptions || (options.http && typeof options.http === 'object' ? options.http : {}) || {}),
      networkPolicy: options.networkPolicy || options.network || options.httpOptions?.networkPolicy || options.http?.networkPolicy,
      network: options.network || options.httpOptions?.network || options.http?.network,
    }) : options.http;
  }

  _hostAndUri(key = '') {
    const clean = normalizeObjectKey(key);
    if (this.forcePathStyle) {
      return { host: this.endpoint, uri: `/${pct(this.bucket)}${clean ? `/${clean.split('/').map(pct).join('/')}` : ''}` };
    }
    return { host: `${this.bucket}.${this.endpoint}`, uri: clean ? `/${clean.split('/').map(pct).join('/')}` : '/' };
  }

  _url(host, uri, query = new URLSearchParams()) {
    const string = query.toString();
    return `${this.protocol}://${host}${uri}${string ? `?${string}` : ''}`;
  }

  _signedHeaders(method, uri, query, headers = {}, payloadHash = 'UNSIGNED-PAYLOAD') {
    const now = new Date();
    const amz = amzDate(now);
    const date = dateStamp(now);
    const signedHeaders = { ...headers, 'x-amz-date': amz, 'x-amz-content-sha256': payloadHash };
    if (this.sessionToken) signedHeaders['x-amz-security-token'] = this.sessionToken;
    const normalized = canonicalHeaders(signedHeaders);
    const canonicalRequest = [method, uri, canonicalQuery(query), normalized.canonical, normalized.signed, payloadHash].join('\n');
    const scope = `${date}/${this.region}/${SERVICE}/aws4_request`;
    const stringToSign = ['AWS4-HMAC-SHA256', amz, scope, sha256Hex(canonicalRequest)].join('\n');
    const signature = hmac(signingKey(this.secretAccessKey, date, this.region), stringToSign, 'hex');
    signedHeaders.authorization = `AWS4-HMAC-SHA256 Credential=${this.accessKeyId}/${scope}, SignedHeaders=${normalized.signed}, Signature=${signature}`;
    return signedHeaders;
  }

  presign({ method = 'GET', key = '', expiresIn = 900, headers = {}, query = {} } = {}) {
    const { host, uri } = this._hostAndUri(key);
    const now = new Date();
    const date = dateStamp(now);
    const amz = amzDate(now);
    const params = new URLSearchParams(query);
    const scope = `${date}/${this.region}/${SERVICE}/aws4_request`;
    params.set('X-Amz-Algorithm', 'AWS4-HMAC-SHA256');
    params.set('X-Amz-Credential', `${this.accessKeyId}/${scope}`);
    params.set('X-Amz-Date', amz);
    params.set('X-Amz-Expires', String(Math.max(1, Math.min(604800, Number(expiresIn) || 900))));
    params.set('X-Amz-SignedHeaders', 'host');
    if (this.sessionToken) params.set('X-Amz-Security-Token', this.sessionToken);
    const canonicalRequest = [method, uri, canonicalQuery(params), `host:${host}\n`, 'host', 'UNSIGNED-PAYLOAD'].join('\n');
    const stringToSign = ['AWS4-HMAC-SHA256', amz, scope, sha256Hex(canonicalRequest)].join('\n');
    params.set('X-Amz-Signature', hmac(signingKey(this.secretAccessKey, date, this.region), stringToSign, 'hex'));
    return { url: this._url(host, uri, params), headers };
  }

  async read(input = {}) {
    const { host, uri } = this._hostAndUri(input.key);
    const query = new URLSearchParams();
    const headers = { host };
    if (input.range) headers.range = input.range;
    if (input.ifMatch) headers['if-match'] = input.ifMatch;
    if (input.ifNoneMatch) headers['if-none-match'] = input.ifNoneMatch;
    const signed = this._signedHeaders('GET', uri, query, headers);
    const { res } = await this.http.request({
      url: this._url(host, uri, query), method: 'GET', headers: signed,
      signal: input.signal, timeoutMs: input.timeoutMs, operation: input.operation,
      expect: { ok: [200, 206] },
    });
    return res;
  }

  async write(input = {}) {
    if (this.readOnly) throw readOnly('S3 mount is read-only');
    if (this.requireContentLength && !Number.isFinite(Number(input.contentLength))) {
      throw badRequest('S3 single-object write requires contentLength on this mount; use multipart for unknown-length streams', {
        code: 'RNFS_CONTENT_LENGTH_REQUIRED',
      });
    }
    const { host, uri } = this._hostAndUri(input.key);
    const query = new URLSearchParams();
    const headers = { host, 'content-type': input.contentType || 'application/octet-stream' };
    if (Number.isFinite(Number(input.contentLength))) headers['content-length'] = String(Number(input.contentLength));
    if (input.ifMatch) headers['if-match'] = input.ifMatch;
    if (input.ifNoneMatch) headers['if-none-match'] = input.ifNoneMatch;
    for (const [key, value] of Object.entries(input.metadata || {})) {
      if (value != null && /^[a-z0-9_-]+$/i.test(key)) headers[`x-amz-meta-${key.toLowerCase()}`] = String(value).slice(0, 2048);
    }
    const signed = this._signedHeaders('PUT', uri, query, headers);
    const { res, headers: responseHeaders } = await this.http.request({
      url: this._url(host, uri, query), method: 'PUT', headers: signed, body: input.stream,
      signal: input.signal, timeoutMs: input.timeoutMs, operation: input.operation,
      idempotencyKey: input.idempotencyKey, idempotent: Boolean(input.ifNoneMatch || input.ifMatch),
      expect: { ok: [200, 201] },
    });
    await drainStream(res, 0, { signal: input.signal });
    return {
      ok: 1,
      etag: String(responseHeaders.etag || '').replace(/^"|"$/g, '') || null,
      versionId: responseHeaders['x-amz-version-id'] || null,
    };
  }

  async remove(input = {}) {
    if (this.readOnly) throw readOnly('S3 mount is read-only');
    const { host, uri } = this._hostAndUri(input.key);
    const query = new URLSearchParams();
    const base = { host };
    if (input.ifMatch) base['if-match'] = input.ifMatch;
    const headers = this._signedHeaders('DELETE', uri, query, base);
    const { res, headers: responseHeaders } = await this.http.request({
      url: this._url(host, uri, query), method: 'DELETE', headers,
      signal: input.signal, timeoutMs: input.timeoutMs, operation: input.operation,
      idempotent: true, expect: { ok: [200, 202, 204] },
    });
    await drainStream(res, 0, { signal: input.signal });
    return { ok: 1, versionId: responseHeaders['x-amz-version-id'] || null };
  }

  async stat(input = {}) {
    const { host, uri } = this._hostAndUri(input.key);
    const query = new URLSearchParams();
    const base = { host };
    if (input.ifMatch) base['if-match'] = input.ifMatch;
    if (input.ifNoneMatch) base['if-none-match'] = input.ifNoneMatch;
    const headers = this._signedHeaders('HEAD', uri, query, base);
    try {
      const { headers: responseHeaders } = await this.http.request({
        url: this._url(host, uri, query), method: 'HEAD', headers,
        signal: input.signal, timeoutMs: input.timeoutMs, operation: input.operation,
        expect: { ok: [200, 304] },
      });
      return {
        type: 'file',
        size: Number(responseHeaders['content-length'] || 0),
        contentType: responseHeaders['content-type'] || null,
        etag: String(responseHeaders.etag || '').replace(/^"|"$/g, '') || null,
        versionId: responseHeaders['x-amz-version-id'] || null,
        lastModified: responseHeaders['last-modified'] || null,
        metadata: Object.fromEntries(Object.entries(responseHeaders).filter(([key]) => key.startsWith('x-amz-meta-')).map(([key, value]) => [key.slice(11), value])),
      };
    } catch (error) {
      if (error?.status === 404 || error?.details?.statusCode === 404) throw notFound('S3 object not found', { key: input.key });
      throw error;
    }
  }

  async exists(input = {}) {
    try { await this.stat(input); return true; }
    catch (error) { if (error?.code === 'RNFS_NOT_FOUND' || error?.status === 404) return false; throw error; }
  }

  async list(input = {}) {
    const { host, uri } = this._hostAndUri('');
    const query = new URLSearchParams();
    query.set('list-type', '2');
    if (input.prefix) query.set('prefix', normalizeObjectKey(input.prefix));
    if (input.delimiter !== null && input.delimiter !== undefined) query.set('delimiter', input.delimiter || '/');
    query.set('max-keys', String(Math.max(1, Math.min(1000, Number(input.limit) || 1000))));
    if (input.cursor) query.set('continuation-token', String(input.cursor));
    const headers = this._signedHeaders('GET', uri, query, { host });
    const { res } = await this.http.request({
      url: this._url(host, uri, query), method: 'GET', headers,
      signal: input.signal, timeoutMs: input.timeoutMs, operation: input.operation,
      expect: { ok: [200] },
    });
    const xml = (await readStreamBuffer(res, 2 * 1024 * 1024, { signal: input.signal })).toString('utf8');
    assertS3XmlSuccess(xml, 'list');
    return parseObjectListXml(xml, {
      maxBytes: 2 * 1024 * 1024,
      maxItems: Math.max(1, Math.min(1_001, Number(input.limit) || 1_000)),
    });
  }

  async copy(input = {}) {
    if (this.readOnly) throw readOnly('S3 mount is read-only');
    const { host, uri } = this._hostAndUri(input.dstKey);
    const query = new URLSearchParams();
    const source = `/${this.bucket}/${normalizeObjectKey(input.srcKey).split('/').map(pct).join('/')}`;
    const base = { host, 'x-amz-copy-source': source };
    if (input.contentType) base['content-type'] = input.contentType;
    if (input.ifMatch) base['x-amz-copy-source-if-match'] = input.ifMatch;
    if (input.ifNoneMatch) base['if-none-match'] = input.ifNoneMatch;
    const headers = this._signedHeaders('PUT', uri, query, base);
    const { res } = await this.http.request({
      url: this._url(host, uri, query), method: 'PUT', headers,
      signal: input.signal, timeoutMs: input.timeoutMs, operation: input.operation,
      idempotent: Boolean(input.ifNoneMatch), expect: { ok: [200] },
    });
    const xml = (await readStreamBuffer(res, 1024 * 1024, { signal: input.signal })).toString('utf8');
    assertS3XmlSuccess(xml, 'copy');
    return { ok: 1, etag: textBetween(xml, 'ETag').replace(/^"|"$/g, '') || null };
  }

  async createMultipart(input = {}) {
    if (this.readOnly) throw readOnly('S3 mount is read-only');
    const { host, uri } = this._hostAndUri(input.key);
    const query = new URLSearchParams([['uploads', '']]);
    const headers = this._signedHeaders('POST', uri, query, { host, 'content-type': input.contentType || 'application/octet-stream' }, EMPTY_SHA256);
    const { res } = await this.http.request({
      url: this._url(host, uri, query), method: 'POST', headers,
      signal: input.signal, timeoutMs: input.timeoutMs, operation: input.operation,
      idempotencyKey: input.idempotencyKey, expect: { ok: [200] },
    });
    const xml = (await readStreamBuffer(res, 1024 * 1024, { signal: input.signal })).toString('utf8');
    assertS3XmlSuccess(xml, 'create-multipart');
    const uploadId = textBetween(xml, 'UploadId');
    if (!uploadId) throw new RNFSError('S3 did not return UploadId', { code: 'RNFS_S3_MULTIPART' });
    return { uploadId, key: normalizeObjectKey(input.key) };
  }

  async uploadPart(input = {}) {
    if (this.readOnly) throw readOnly('S3 mount is read-only');
    const partNumber = Number(input.partNumber);
    if (!Number.isInteger(partNumber) || partNumber < 1 || partNumber > 10_000) throw badRequest('S3 partNumber must be between 1 and 10000');
    const { host, uri } = this._hostAndUri(input.key);
    const query = new URLSearchParams([['partNumber', String(partNumber)], ['uploadId', String(input.uploadId)]]);
    const base = { host };
    if (Number.isFinite(Number(input.contentLength))) base['content-length'] = String(Number(input.contentLength));
    const headers = this._signedHeaders('PUT', uri, query, base);
    const { res, headers: responseHeaders } = await this.http.request({
      url: this._url(host, uri, query), method: 'PUT', headers, body: input.stream,
      signal: input.signal, timeoutMs: input.timeoutMs, operation: input.operation,
      expect: { ok: [200] },
    });
    await drainStream(res, 0, { signal: input.signal });
    return { partNumber, etag: String(responseHeaders.etag || '').replace(/^"|"$/g, '') };
  }

  async completeMultipart(input = {}) {
    if (this.readOnly) throw readOnly('S3 mount is read-only');
    if (!Array.isArray(input.parts) || input.parts.length === 0 || input.parts.length > 10_000) {
      throw badRequest('S3 completeMultipart requires 1..10000 parts');
    }
    const seen = new Set();
    for (const part of input.parts) {
      const number = Number(part?.partNumber);
      if (!Number.isInteger(number) || number < 1 || number > 10_000 || !part?.etag || seen.has(number)) {
        throw badRequest('S3 completeMultipart contains an invalid or duplicate part');
      }
      seen.add(number);
    }
    const body = xmlCompleteMultipart(input.parts);
    const { host, uri } = this._hostAndUri(input.key);
    const query = new URLSearchParams([['uploadId', String(input.uploadId)]]);
    const headers = this._signedHeaders('POST', uri, query, { host, 'content-type': 'application/xml', 'content-length': Buffer.byteLength(body) }, sha256Hex(body));
    const { res } = await this.http.request({
      url: this._url(host, uri, query), method: 'POST', headers, body: Readable.from([body]),
      signal: input.signal, timeoutMs: input.timeoutMs, operation: input.operation,
      idempotencyKey: input.idempotencyKey, expect: { ok: [200] },
    });
    const xml = (await readStreamBuffer(res, 1024 * 1024, { signal: input.signal })).toString('utf8');
    assertS3XmlSuccess(xml, 'complete-multipart');
    return { ok: 1, etag: textBetween(xml, 'ETag').replace(/^"|"$/g, '') || null };
  }

  async abortMultipart(input = {}) {
    if (this.readOnly) throw readOnly('S3 mount is read-only');
    const { host, uri } = this._hostAndUri(input.key);
    const query = new URLSearchParams([['uploadId', String(input.uploadId)]]);
    const headers = this._signedHeaders('DELETE', uri, query, { host });
    const { res } = await this.http.request({
      url: this._url(host, uri, query), method: 'DELETE', headers,
      signal: input.signal, timeoutMs: input.timeoutMs, operation: input.operation,
      idempotent: true, expect: { ok: [200, 202, 204] },
    });
    await drainStream(res, 0, { signal: input.signal });
    return { ok: 1 };
  }

  async close() {
    if (this._ownsHttp) await this.http.close?.();
    await super.close();
  }
}

export default S3Driver;
```

## Change 16: `src/fs/src/fs/drivers/WebDAVDriver.js`

**File**: `src/fs/src/fs/drivers/WebDAVDriver.js`

**Anchor**: Locate this exact line or block:

```js
'use strict';

import { Readable } from 'node:stream';
import { BaseDriver } from './BaseDriver.js';
import { HttpClient } from '../http/HttpClient.js';
import { normalizeObjectKey, normalizeVfsPath } from '../utils/path.js';
import { drainStream } from '../utils/stream.js';
import { blocks, textBetween, escapeXml } from '../utils/xml.js';
import { notFound, readOnly } from '../errors.js';

function joinBase(baseUrl, p) {
  const b = String(baseUrl || '').replace(/\/+$/, '');
  const clean = normalizeObjectKey(p);
  return `${b}/${clean}`;
}
function basicAuth(username, password) {
  if (!username) return null;
  return 'Basic ' + Buffer.from(`${username}:${password || ''}`).toString('base64');
}
function propfindBody() {
  return `<?xml version="1.0"?><d:propfind xmlns:d="DAV:"><d:prop><d:getcontentlength/><d:getcontenttype/><d:getetag/><d:getlastmodified/><d:resourcetype/></d:prop></d:propfind>`;
}
function parseMultiStatus(xml, basePath = '/') {
  const out = [];
  for (const block of blocks(xml, 'd:response').concat(blocks(xml, 'response'))) {
    const href = textBetween(block, 'd:href') || textBetween(block, 'href');
    if (!href) continue;
    const isDir = /<d:collection\s*\/>|<collection\s*\/>/i.test(block);
    const decoded = decodeURIComponent(href).replace(/\/+$/, '');
    out.push({
      href,
      path: normalizeVfsPath(decoded || basePath),
      name: decoded.split('/').filter(Boolean).pop() || '/',
      type: isDir ? 'dir' : 'file',
      size: Number(textBetween(block, 'd:getcontentlength') || textBetween(block, 'getcontentlength') || 0),
      contentType: textBetween(block, 'd:getcontenttype') || textBetween(block, 'getcontenttype') || null,
      etag: textBetween(block, 'd:getetag') || textBetween(block, 'getetag') || null,
      lastModified: textBetween(block, 'd:getlastmodified') || textBetween(block, 'getlastmodified') || null,
    });
  }
  return out;
}

export class WebDAVDriver extends BaseDriver {
  constructor(options = {}) {
    super({ ...options, capabilities: ['read', 'write', 'remove', 'mkdir', 'stat', 'exists', 'list', 'copy', 'move'] });
    if (!options.baseUrl) throw new Error('[RNFS:WebDAVDriver] baseUrl is required');
    this.baseUrl = options.baseUrl;
    this.auth = options.auth || {};
    this.readOnly = options.readOnly === true;
    this.http = options.http || new HttpClient(options.http || {});
  }

  _headers(extra = {}) {
    const h = { ...extra };
    const a = basicAuth(this.auth.username, this.auth.password);
    if (a) h.authorization = a;
    return h;
  }

  async read({ path, range = null, signal = undefined } = {}) {
    const headers = this._headers();
    if (range) headers.range = range;
    const { res } = await this.http.request({ url: joinBase(this.baseUrl, path), method: 'GET', headers, signal, expect: { ok: [200, 206] } });
    return res;
  }

  async write({ path, stream, contentType = 'application/octet-stream', signal = undefined } = {}) {
    if (this.readOnly) throw readOnly('WebDAV mount is read-only');
    const { res, headers } = await this.http.request({ url: joinBase(this.baseUrl, path), method: 'PUT', headers: this._headers({ 'content-type': contentType }), body: stream, signal, expect: { ok: [200, 201, 204] } });
    await drainStream(res, 0);
    return { ok: 1, etag: String(headers.etag || '').replace(/^"|"$/g, '') || null };
  }

  async remove({ path, signal = undefined } = {}) {
    if (this.readOnly) throw readOnly('WebDAV mount is read-only');
    const { res } = await this.http.request({ url: joinBase(this.baseUrl, path), method: 'DELETE', headers: this._headers(), signal, expect: { ok: [200, 202, 204, 404] } });
    await drainStream(res, 0);
    return { ok: 1 };
  }

  async mkdir({ path, signal = undefined } = {}) {
    if (this.readOnly) throw readOnly('WebDAV mount is read-only');
    const { res } = await this.http.request({ url: joinBase(this.baseUrl, path), method: 'MKCOL', headers: this._headers(), signal, expect: { ok: [200, 201, 204, 405] } });
    await drainStream(res, 0);
    return { ok: 1 };
  }

  async stat({ path, signal = undefined } = {}) {
    try {
      const { res } = await this.http.request({ url: joinBase(this.baseUrl, path), method: 'PROPFIND', headers: this._headers({ depth: '0', 'content-type': 'application/xml' }), body: Readable.from([propfindBody()]), signal, expect: { ok: [207] } });
      const xml = (await drainStream(res, 1024 * 1024)).toString('utf8');
      const first = parseMultiStatus(xml, path)[0];
      if (!first) throw notFound('WebDAV path not found', { path });
      return first;
    } catch (err) {
      if (err?.status === 404 || err?.details?.statusCode === 404) throw notFound('WebDAV path not found', { path });
      throw err;
    }
  }

  async exists({ path, signal = undefined } = {}) {
    try { await this.stat({ path, signal }); return true; } catch (err) { if (err?.code === 'RNFS_NOT_FOUND' || err?.status === 404) return false; throw err; }
  }

  async list({ path = '/', signal = undefined } = {}) {
    const { res } = await this.http.request({ url: joinBase(this.baseUrl, path), method: 'PROPFIND', headers: this._headers({ depth: '1', 'content-type': 'application/xml' }), body: Readable.from([propfindBody()]), signal, expect: { ok: [207] } });
    const xml = (await drainStream(res, 2 * 1024 * 1024)).toString('utf8');
    const base = normalizeVfsPath(path).replace(/\/+$/, '');
    const items = parseMultiStatus(xml, path).filter((item, idx) => idx !== 0 && item.path.replace(/\/+$/, '') !== base);
    return { items, nextCursor: null, truncated: false };
  }

  async copy({ srcPath, dstPath, overwrite = true, signal = undefined } = {}) {
    if (this.readOnly) throw readOnly('WebDAV mount is read-only');
    const { res } = await this.http.request({ url: joinBase(this.baseUrl, srcPath), method: 'COPY', headers: this._headers({ destination: joinBase(this.baseUrl, dstPath), overwrite: overwrite ? 'T' : 'F' }), signal, expect: { ok: [200, 201, 204] } });
    await drainStream(res, 0);
    return { ok: 1 };
  }

  async move({ srcPath, dstPath, overwrite = true, signal = undefined } = {}) {
    if (this.readOnly) throw readOnly('WebDAV mount is read-only');
    const { res } = await this.http.request({ url: joinBase(this.baseUrl, srcPath), method: 'MOVE', headers: this._headers({ destination: joinBase(this.baseUrl, dstPath), overwrite: overwrite ? 'T' : 'F' }), signal, expect: { ok: [200, 201, 204] } });
    await drainStream(res, 0);
    return { ok: 1 };
  }
}
```

**Action**: Replace it with:

**Payload**:

```js
'use strict';

import { Readable } from 'node:stream';
import { BaseDriver } from './BaseDriver.js';
import { HttpClient } from '../http/HttpClient.js';
import { normalizeObjectKey, normalizeVfsPath } from '../utils/path.js';
import { drainStream } from '../utils/stream.js';
import { assertSafeXml, blocks, textBetween } from '../utils/xml.js';
import { notFound, readOnly, badRequest, tooLarge } from '../errors.js';

function joinBase(baseUrl, objectPath = '') {
  const base = new URL(String(baseUrl));
  if (base.username || base.password) {
    throw badRequest('WebDAV credentials must be configured separately from baseUrl.');
  }
  const clean = normalizeObjectKey(objectPath);
  const basePath = base.pathname.endsWith('/') ? base.pathname : `${base.pathname}/`;
  const encoded = clean.split('/').filter(Boolean).map(encodeURIComponent).join('/');
  base.pathname = `${basePath}${encoded}`.replace(/\/{2,}/g, '/');
  base.search = '';
  base.hash = '';
  return base.toString();
}
function basicAuth(username, password) {
  if (!username) return null;
  return `Basic ${Buffer.from(`${username}:${password || ''}`, 'utf8').toString('base64')}`;
}
function propfindBody() {
  return '<?xml version="1.0"?><d:propfind xmlns:d="DAV:"><d:prop>' +
    '<d:getcontentlength/><d:getcontenttype/><d:getetag/><d:getlastmodified/>' +
    '<d:resourcetype/></d:prop></d:propfind>';
}
function safeDecode(value) {
  try { return decodeURIComponent(value); }
  catch { throw badRequest('WebDAV response contains a malformed encoded href.'); }
}
function parseMultiStatus(xml, basePath = '/', options = {}) {
  assertSafeXml(xml, options);
  const output = [];
  const maximum = Math.max(1, Number(options.maxItems) || 10_000);
  for (const block of blocks(xml, 'd:response').concat(blocks(xml, 'response'))) {
    if (output.length >= maximum) throw tooLarge('WebDAV multistatus exceeds the configured item limit.', { maximum });
    const href = textBetween(block, 'd:href') || textBetween(block, 'href');
    if (!href) continue;
    const isDirectory = /<(?:d:)?collection\s*\/?\s*>/i.test(block);
    const decoded = safeDecode(href).replace(/\/+$/, '');
    output.push({
      href,
      path: normalizeVfsPath(decoded || basePath),
      name: decoded.split('/').filter(Boolean).pop() || '/',
      type: isDirectory ? 'dir' : 'file',
      size: Number(textBetween(block, 'd:getcontentlength') || textBetween(block, 'getcontentlength') || 0),
      contentType: textBetween(block, 'd:getcontenttype') || textBetween(block, 'getcontenttype') || null,
      etag: (textBetween(block, 'd:getetag') || textBetween(block, 'getetag') || '').replace(/^"|"$/g, '') || null,
      lastModified: textBetween(block, 'd:getlastmodified') || textBetween(block, 'getlastmodified') || null,
    });
  }
  return output;
}

export class WebDAVDriver extends BaseDriver {
  constructor(options = {}) {
    super({
      ...options,
      name: options.name || 'webdav',
      capabilities: [
        'read', 'range.read', 'write', 'remove', 'mkdir', 'stat', 'exists',
        'list', 'copy', 'move', 'conditional.write',
      ],
      capabilityDetails: {
        implementation: 'webdav-rfc4918',
        consistency: 'server-defined',
        atomicity: {
          write: 'server-defined',
          copy: 'server-defined',
          move: 'server-defined-same-server-only',
        },
        range: { read: true, serverDependent: true },
        cursor: { list: false },
        conditional: { ifMatch: true, ifNoneMatch: true },
      },
    });
    if (!options.baseUrl) throw new Error('[RNFS:WebDAVDriver] baseUrl is required');
    this.baseUrl = String(options.baseUrl);
    this.auth = {
      username: options.auth?.username ?? options.username ?? null,
      password: options.auth?.password ?? options.password ?? null,
    };
    this.readOnly = options.readOnly === true;
    this.maxXmlBytes = Math.max(1_024, Number(options.maxXmlBytes) || 2 * 1024 * 1024);
    this.maxListItems = Math.max(1, Number(options.maxListItems) || 10_000);
    this._ownsHttp = !options.http || typeof options.http.request !== 'function';
    this.http = this._ownsHttp
      ? new HttpClient({ ...(options.http || {}), network: options.network || options.http?.network })
      : options.http;
    // Validate once at construction so malformed/userinfo URLs fail before use.
    joinBase(this.baseUrl, '');
  }

  _headers(extra = {}) {
    const headers = { ...extra };
    const authorization = basicAuth(this.auth.username, this.auth.password);
    if (authorization) headers.authorization = authorization;
    return headers;
  }

  async read(input = {}) {
    const headers = this._headers();
    if (input.range) headers.range = input.range;
    const { res } = await this.http.request({
      url: joinBase(this.baseUrl, input.path),
      method: 'GET',
      headers,
      signal: input.signal,
      operation: input.operation,
      expect: { ok: [200, 206] },
    });
    return res;
  }

  async write(input = {}) {
    if (this.readOnly) throw readOnly('WebDAV mount is read-only');
    const headers = this._headers({ 'content-type': input.contentType || 'application/octet-stream' });
    if (Number.isSafeInteger(Number(input.contentLength)) && Number(input.contentLength) >= 0) {
      headers['content-length'] = String(Number(input.contentLength));
    }
    if (input.ifMatch != null) headers['if-match'] = String(input.ifMatch);
    if (input.ifNoneMatch != null) headers['if-none-match'] = String(input.ifNoneMatch);
    const response = await this.http.request({
      url: joinBase(this.baseUrl, input.path),
      method: 'PUT',
      headers,
      body: input.stream,
      signal: input.signal,
      operation: input.operation,
      idempotent: input.idempotent === true || input.ifNoneMatch === '*' || input.idempotencyKey != null,
      idempotencyKey: input.idempotencyKey,
      expect: { ok: [200, 201, 204] },
    });
    await drainStream(response.res, 0);
    return {
      ok: 1,
      etag: String(response.headers.etag || '').replace(/^"|"$/g, '') || null,
    };
  }

  async remove(input = {}) {
    if (this.readOnly) throw readOnly('WebDAV mount is read-only');
    const headers = this._headers();
    if (input.ifMatch != null) headers['if-match'] = String(input.ifMatch);
    const response = await this.http.request({
      url: joinBase(this.baseUrl, input.path),
      method: 'DELETE',
      headers,
      signal: input.signal,
      operation: input.operation,
      idempotent: true,
      expect: { ok: [200, 202, 204, 404] },
    });
    await drainStream(response.res, 0);
    return { ok: 1 };
  }

  async mkdir(input = {}) {
    if (this.readOnly) throw readOnly('WebDAV mount is read-only');
    const response = await this.http.request({
      url: joinBase(this.baseUrl, input.path),
      method: 'MKCOL',
      headers: this._headers(),
      signal: input.signal,
      operation: input.operation,
      expect: { ok: [200, 201, 204, 405] },
    });
    await drainStream(response.res, 0);
    return { ok: 1 };
  }

  async stat(input = {}) {
    const body = propfindBody();
    try {
      const response = await this.http.request({
        url: joinBase(this.baseUrl, input.path),
        method: 'PROPFIND',
        headers: this._headers({
          depth: '0',
          'content-type': 'application/xml',
          'content-length': String(Buffer.byteLength(body)),
        }),
        body: Readable.from([body]),
        signal: input.signal,
        operation: input.operation,
        expect: { ok: [207] },
      });
      const xml = (await drainStream(response.res, this.maxXmlBytes)).toString('utf8');
      const first = parseMultiStatus(xml, input.path, {
        maxBytes: this.maxXmlBytes,
        maxItems: 2,
      })[0];
      if (!first) throw notFound('WebDAV path not found', { path: input.path });
      return first;
    } catch (error) {
      if (error?.status === 404 || error?.details?.statusCode === 404) {
        throw notFound('WebDAV path not found', { path: input.path });
      }
      throw error;
    }
  }

  async exists(input = {}) {
    try { await this.stat(input); return true; }
    catch (error) {
      if (error?.code === 'RNFS_NOT_FOUND' || error?.status === 404) return false;
      throw error;
    }
  }

  async list(input = {}) {
    const limit = Math.max(1, Math.min(this.maxListItems, Number(input.limit) || this.maxListItems));
    const body = propfindBody();
    const response = await this.http.request({
      url: joinBase(this.baseUrl, input.path || '/'),
      method: 'PROPFIND',
      headers: this._headers({
        depth: '1',
        'content-type': 'application/xml',
        'content-length': String(Buffer.byteLength(body)),
      }),
      body: Readable.from([body]),
      signal: input.signal,
      operation: input.operation,
      expect: { ok: [207] },
    });
    const xml = (await drainStream(response.res, this.maxXmlBytes)).toString('utf8');
    const base = normalizeVfsPath(input.path || '/').replace(/\/+$/, '');
    const parsed = parseMultiStatus(xml, input.path || '/', {
      maxBytes: this.maxXmlBytes,
      maxItems: limit + 2,
    }).filter((item, index) => index !== 0 && item.path.replace(/\/+$/, '') !== base);
    return {
      items: parsed.slice(0, limit),
      nextCursor: null,
      truncated: parsed.length > limit,
    };
  }

  async copy(input = {}) {
    if (this.readOnly) throw readOnly('WebDAV mount is read-only');
    const response = await this.http.request({
      url: joinBase(this.baseUrl, input.srcPath),
      method: 'COPY',
      headers: this._headers({
        destination: joinBase(this.baseUrl, input.dstPath),
        overwrite: input.overwrite === false ? 'F' : 'T',
      }),
      signal: input.signal,
      operation: input.operation,
      expect: { ok: [200, 201, 204] },
    });
    await drainStream(response.res, 0);
    return { ok: 1, atomic: false, semantics: 'server-defined' };
  }

  async move(input = {}) {
    if (this.readOnly) throw readOnly('WebDAV mount is read-only');
    const response = await this.http.request({
      url: joinBase(this.baseUrl, input.srcPath),
      method: 'MOVE',
      headers: this._headers({
        destination: joinBase(this.baseUrl, input.dstPath),
        overwrite: input.overwrite === false ? 'F' : 'T',
      }),
      signal: input.signal,
      operation: input.operation,
      expect: { ok: [200, 201, 204] },
    });
    await drainStream(response.res, 0);
    return { ok: 1, atomic: null, semantics: 'server-defined-same-server' };
  }

  async close() {
    if (this._ownsHttp) await this.http.close?.();
    this.auth.password = null;
    await super.close();
  }
}

export default WebDAVDriver;
```

## Change 17: `src/fs/src/fs/drivers/index.js`

**File**: `src/fs/src/fs/drivers/index.js`

**Anchor**: Locate this exact line or block:

```js
'use strict';

export { BaseDriver } from './BaseDriver.js';
export { LocalDriver } from './LocalDriver.js';
export { S3Driver } from './S3Driver.js';
export {
  S3CompatibleDriver,
  DigitalOceanSpacesDriver,
  CloudflareR2Driver,
  WasabiDriver,
  BackblazeB2Driver,
  LinodeObjectStorageDriver,
  VultrObjectStorageDriver,
  ScalewayObjectStorageDriver,
  MinioDriver,
  CephObjectStorageDriver,
  normalizeS3CompatibleOptions,
  resolveS3CompatibleProvider,
  createS3CompatibleDriver,
} from './S3CompatibleDriver.js';
export { GCSDriver } from './GCSDriver.js';
export { AzureBlobDriver } from './AzureBlobDriver.js';
export { WebDAVDriver } from './WebDAVDriver.js';
export { MemoryDriver } from './MemoryDriver.js';
export { HttpReadOnlyDriver } from './HttpReadOnlyDriver.js';
```

**Action**: Replace it with:

**Payload**:

```js
'use strict';

export { BaseDriver } from './BaseDriver.js';
export { LocalDriver } from './LocalDriver.js';
export { S3Driver } from './S3Driver.js';
export {
  S3CompatibleDriver,
  DigitalOceanSpacesDriver,
  CloudflareR2Driver,
  WasabiDriver,
  BackblazeB2Driver,
  LinodeObjectStorageDriver,
  VultrObjectStorageDriver,
  ScalewayObjectStorageDriver,
  MinioDriver,
  CephObjectStorageDriver,
  normalizeS3CompatibleOptions,
  resolveS3CompatibleProvider,
  createS3CompatibleDriver,
} from './S3CompatibleDriver.js';
export { GCSDriver } from './GCSDriver.js';
export { AzureBlobDriver } from './AzureBlobDriver.js';
export { WebDAVDriver } from './WebDAVDriver.js';
export { MemoryDriver } from './MemoryDriver.js';
export { HttpReadOnlyDriver } from './HttpReadOnlyDriver.js';
```

## Change 18: `src/fs/src/fs/errors.js`

**File**: `src/fs/src/fs/errors.js`

**Anchor**: Locate this exact line or block:

```js
'use strict';

export class RNFSError extends Error {
  constructor(message, options = {}) {
    super(message || 'RawNode filesystem error');
    this.name = 'RNFSError';
    this.code = options.code || 'RNFS_ERROR';
    this.status = Number.isInteger(options.status) ? options.status : 500;
    this.retryable = options.retryable === true;
    this.details = options.details || null;
    if (options.cause !== undefined) this.cause = options.cause;
  }
}

export function rnfsError(message, options = {}) {
  return new RNFSError(message, options);
}

export function notFound(message = 'File not found', details = null) {
  return new RNFSError(message, { code: 'RNFS_NOT_FOUND', status: 404, details });
}

export function forbidden(message = 'Filesystem access denied', details = null) {
  return new RNFSError(message, { code: 'RNFS_FORBIDDEN', status: 403, details });
}

export function conflict(message = 'Filesystem conflict', details = null) {
  return new RNFSError(message, { code: 'RNFS_CONFLICT', status: 409, details });
}

export function notImplemented(message = 'Filesystem operation is not implemented', details = null) {
  return new RNFSError(message, { code: 'RNFS_NOT_IMPLEMENTED', status: 501, details });
}

export function badRequest(message = 'Invalid filesystem request', details = null) {
  return new RNFSError(message, { code: 'RNFS_BAD_REQUEST', status: 400, details });
}

export function readOnly(message = 'Filesystem mount is read-only', details = null) {
  return new RNFSError(message, { code: 'RNFS_READONLY', status: 403, details });
}

export function tooLarge(message = 'Filesystem payload too large', details = null) {
  return new RNFSError(message, { code: 'RNFS_TOO_LARGE', status: 413, details });
}

export function aborted(message = 'Filesystem operation aborted', details = null) {
  return new RNFSError(message, { code: 'RNFS_ABORTED', status: 499, details });
}

export function normalizeError(err, fallback = {}) {
  if (err instanceof RNFSError) return err;
  const code = err?.code === 'ENOENT' ? 'RNFS_NOT_FOUND' : (fallback.code || 'RNFS_ERROR');
  const status = err?.code === 'ENOENT' ? 404 : (fallback.status || 500);
  return new RNFSError(err?.message || String(err), {
    code,
    status,
    retryable: fallback.retryable === true,
    cause: err,
    details: fallback.details || null,
  });
}
```

**Action**: Replace it with:

**Payload**:

```js
'use strict';

const SECRET_KEY = /(?:secret|token|password|private.?key|access.?key|credential|account.?key|sas|signature|authorization|cookie)/i;

function safeValue(value, depth = 0, seen = new WeakSet()) {
  if (depth > 6) return '[truncated]';
  if (value == null || typeof value === 'boolean' || typeof value === 'number') return value;
  if (typeof value === 'string') return value.length > 2048 ? `${value.slice(0, 2048)}…` : value;
  if (typeof value === 'bigint') return value.toString();
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) return `[bytes:${value.byteLength}]`;
  if (value instanceof Error) return {
    name: value.name,
    code: value.code || null,
    message: value.message,
  };
  if (typeof value !== 'object') return String(value);
  if (seen.has(value)) return '[circular]';
  seen.add(value);
  if (Array.isArray(value)) return value.slice(0, 100).map((entry) => safeValue(entry, depth + 1, seen));
  const output = {};
  for (const [key, entry] of Object.entries(value).slice(0, 100)) {
    output[key] = SECRET_KEY.test(key) ? '[redacted]' : safeValue(entry, depth + 1, seen);
  }
  return output;
}

export class RNFSError extends Error {
  constructor(message, options = {}) {
    super(message || 'RawNode filesystem error', options.cause === undefined ? undefined : { cause: options.cause });
    this.name = options.name || this.constructor.name || 'RNFSError';
    this.code = options.code || 'RNFS_ERROR';
    this.status = Number.isInteger(options.status) ? options.status : 500;
    this.retryable = options.retryable === true;
    this.details = options.details == null ? null : options.details;
    this.operationId = options.operationId || options.operation?.operationId || null;
    this.correlationId = options.correlationId || options.operation?.correlationId || null;
    this.delivery = options.delivery || options.operation?.delivery || null;
    this.committed = options.committed === true;
    this.expose = options.expose === true || this.status < 500;
    this.retryAfterMs = Number.isFinite(Number(options.retryAfterMs)) ? Math.max(0, Number(options.retryAfterMs)) : null;
  }

  withOperation(operation, overrides = {}) {
    if (!operation) return this;
    this.operationId ||= operation.operationId || null;
    this.correlationId ||= operation.correlationId || null;
    this.delivery = overrides.delivery || this.delivery || operation.delivery || null;
    this.committed = overrides.committed === true || this.committed === true;
    const operationDetails = typeof operation.toJSON === 'function'
      ? operation.toJSON({ includeSubject: false })
      : {
          operationId: operation.operationId || null,
          correlationId: operation.correlationId || null,
          delivery: operation.delivery || null,
        };
    this.details = {
      ...(this.details && typeof this.details === 'object' ? this.details : {}),
      operation: operationDetails,
      ...overrides.details,
    };
    return this;
  }

  toJSON(options = {}) {
    return {
      name: this.name,
      code: this.code,
      message: this.expose || options.exposeInternal === true ? this.message : 'Filesystem operation failed.',
      status: this.status,
      retryable: this.retryable,
      retryAfterMs: this.retryAfterMs,
      operationId: this.operationId,
      correlationId: this.correlationId,
      delivery: this.delivery,
      committed: this.committed,
      details: safeValue(this.details),
    };
  }
}

export class RNFSConfigurationError extends RNFSError {
  constructor(message, options = {}) {
    super(message, { ...options, name: 'RNFSConfigurationError', code: options.code || 'RNFS_CONFIGURATION_ERROR', status: 500 });
  }
}

export class RNFSCapabilityError extends RNFSError {
  constructor(message, options = {}) {
    super(message, { ...options, name: 'RNFSCapabilityError', code: options.code || 'RNFS_CAPABILITY_UNSUPPORTED', status: 501 });
  }
}

export class RNFSOperationAbortedError extends RNFSError {
  constructor(message = 'Filesystem operation aborted', options = {}) {
    super(message, { ...options, name: 'RNFSOperationAbortedError', code: options.code || 'RNFS_ABORTED', status: options.status || 499, retryable: false });
  }
}

export class RNFSDeadlineExceededError extends RNFSError {
  constructor(message = 'Filesystem operation deadline exceeded', options = {}) {
    super(message, { ...options, name: 'RNFSDeadlineExceededError', code: options.code || 'RNFS_DEADLINE_EXCEEDED', status: options.status || 504, retryable: options.retryable !== false });
  }
}

export class RNFSAdmissionRejectedError extends RNFSError {
  constructor(message = 'Filesystem operation admission rejected', options = {}) {
    super(message, { ...options, name: 'RNFSAdmissionRejectedError', code: options.code || 'RNFS_ADMISSION_REJECTED', status: options.status || 503, retryable: options.retryable !== false });
  }
}

export class RNFSPreconditionFailedError extends RNFSError {
  constructor(message = 'Filesystem operation precondition failed', options = {}) {
    super(message, { ...options, name: 'RNFSPreconditionFailedError', code: options.code || 'RNFS_PRECONDITION_FAILED', status: options.status || 412, retryable: false });
  }
}

export class RNFSPartialCommitError extends RNFSError {
  constructor(message = 'Filesystem operation partially committed', options = {}) {
    super(message, { ...options, name: 'RNFSPartialCommitError', code: options.code || 'RNFS_PARTIAL_COMMIT', status: options.status || 500, retryable: false, committed: options.committed === true });
  }
}

export class RNFSIntegrityError extends RNFSError {
  constructor(message = 'Filesystem integrity verification failed', options = {}) {
    super(message, { ...options, name: 'RNFSIntegrityError', code: options.code || 'RNFS_INTEGRITY_FAILED', status: options.status || 422, retryable: false });
  }
}

export class RNFSSecurityError extends RNFSError {
  constructor(message = 'Filesystem security policy rejected the operation', options = {}) {
    super(message, { ...options, name: 'RNFSSecurityError', code: options.code || 'RNFS_SECURITY_REJECTED', status: options.status || 403, retryable: false });
  }
}

export function rnfsError(message, options = {}) {
  return new RNFSError(message, options);
}

export function notFound(message = 'File not found', details = null) {
  return new RNFSError(message, { code: 'RNFS_NOT_FOUND', status: 404, details });
}

export function forbidden(message = 'Filesystem access denied', details = null) {
  return new RNFSError(message, { code: 'RNFS_FORBIDDEN', status: 403, details });
}

export function conflict(message = 'Filesystem conflict', details = null) {
  return new RNFSError(message, { code: 'RNFS_CONFLICT', status: 409, details });
}

export function notImplemented(message = 'Filesystem operation is not implemented', details = null) {
  return new RNFSCapabilityError(message, { code: 'RNFS_NOT_IMPLEMENTED', status: 501, details });
}

export function badRequest(message = 'Invalid filesystem request', details = null) {
  return new RNFSError(message, { code: 'RNFS_BAD_REQUEST', status: 400, details });
}

export function readOnly(message = 'Filesystem mount is read-only', details = null) {
  return new RNFSError(message, { code: 'RNFS_READONLY', status: 403, details });
}

export function tooLarge(message = 'Filesystem payload too large', details = null) {
  return new RNFSError(message, { code: 'RNFS_TOO_LARGE', status: 413, details });
}

export function aborted(message = 'Filesystem operation aborted', details = null) {
  return new RNFSOperationAbortedError(message, { details });
}

export function deadlineExceeded(message = 'Filesystem operation deadline exceeded', details = null) {
  return new RNFSDeadlineExceededError(message, { details });
}

export function admissionRejected(message = 'Filesystem operation admission rejected', details = null) {
  return new RNFSAdmissionRejectedError(message, { details });
}

export function preconditionFailed(message = 'Filesystem operation precondition failed', details = null) {
  return new RNFSPreconditionFailedError(message, { details });
}

export function normalizeError(err, fallback = {}) {
  if (err instanceof RNFSError) {
    if (fallback.operation && typeof err.withOperation === 'function') err.withOperation(fallback.operation, fallback);
    return err;
  }

  if (err?.name === 'AbortError' || err?.code === 'ABORT_ERR') {
    const reason = fallback.operation?.signal?.reason;
    if (reason instanceof RNFSError) return reason.withOperation?.(fallback.operation) || reason;
    return new RNFSOperationAbortedError(err?.message || 'Filesystem operation aborted', {
      cause: err,
      details: fallback.details || null,
      operation: fallback.operation,
      delivery: fallback.delivery,
    });
  }

  const code = err?.code === 'ENOENT'
    ? 'RNFS_NOT_FOUND'
    : err?.code === 'EEXIST'
      ? 'RNFS_CONFLICT'
      : err?.code === 'EACCES' || err?.code === 'EPERM'
        ? 'RNFS_FORBIDDEN'
        : (fallback.code || 'RNFS_ERROR');
  const status = code === 'RNFS_NOT_FOUND'
    ? 404
    : code === 'RNFS_CONFLICT'
      ? 409
      : code === 'RNFS_FORBIDDEN'
        ? 403
        : (fallback.status || 500);

  const normalized = new RNFSError(err?.message || String(err), {
    code,
    status,
    retryable: fallback.retryable === true,
    cause: err,
    details: fallback.details || null,
    operation: fallback.operation,
    delivery: fallback.delivery,
    committed: fallback.committed,
  });
  if (fallback.operation) normalized.withOperation(fallback.operation, fallback);
  return normalized;
}

export function serializeRNFSError(error, options = {}) {
  return error instanceof RNFSError
    ? error.toJSON(options)
    : normalizeError(error).toJSON(options);
}
```

## Change 19: `src/fs/src/fs/facades.js`

**File**: `src/fs/src/fs/facades.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

let application = null;

function resolve(accessor) {
  if (!application) {
    throw new Error('RNFS facade application is not configured. Boot RNFSServiceProvider or call setFilesystemFacadeApplication(app).');
  }
  try {
    const value = application.resolve?.(accessor) ?? application.container?.resolve?.(accessor);
    if (value != null) return value;
  } catch (error) {
    throw new Error(`RNFS facade root '${accessor}' could not be resolved.`, { cause: error });
  }
  throw new Error(`RNFS facade root '${accessor}' is not bound.`);
}

function createFacade(accessor) {
  class FilesystemFacade {
    static getAccessor() { return accessor; }
    static setApplication(app) { application = app; return this; }
    static getApplication() { return application; }
    static resolveFacadeInstance() { return resolve(accessor); }
  }
  return new Proxy(FilesystemFacade, {
    get(target, property, receiver) {
      if (Reflect.has(target, property)) return Reflect.get(target, property, receiver);
      const instance = target.resolveFacadeInstance();
      const value = Reflect.get(instance, property);
      return typeof value === 'function' ? value.bind(instance) : value;
    },
  });
}

export const Storage = createFacade('storage');
export const Files = createFacade('storage');
export const FileSystem = createFacade('fs');

export function setFilesystemFacadeApplication(app) {
  application = app;
  return app;
}

export function clearFilesystemFacadeApplication(app = null) {
  if (app == null || app === application) application = null;
}
```

## Change 20: `src/fs/src/fs/http/HttpClient.js`

**File**: `src/fs/src/fs/http/HttpClient.js`

**Anchor**: Locate this exact line or block:

```js
'use strict';

import http from 'node:http';
import https from 'node:https';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import { drainStream, isReadableStream } from '../utils/stream.js';
import { RNFSError, aborted } from '../errors.js';

function bodyToReadable(body) {
  if (body == null) return null;
  if (isReadableStream(body)) return body;
  if (Buffer.isBuffer(body) || body instanceof Uint8Array || typeof body === 'string') return Readable.from([body]);
  return null;
}

export class HttpClient {
  constructor(options = {}) {
    this.timeoutMs = Number(options.timeoutMs || 30_000);
    this.retries = Number(options.retries || 1);
    this.retryDelayMs = Number(options.retryDelayMs || 100);
    this.errorBodyLimit = Number(options.errorBodyLimit || 64 * 1024);
    this.httpAgent = options.httpAgent || new http.Agent({ keepAlive: true, maxSockets: options.maxSockets || 256 });
    this.httpsAgent = options.httpsAgent || new https.Agent({ keepAlive: true, maxSockets: options.maxSockets || 256 });
  }

  async request(options) {
    const attempts = Math.max(1, Number(options.retries ?? this.retries) + 1);
    let lastErr;
    for (let attempt = 1; attempt <= attempts; attempt++) {
      try {
        return await this._requestOnce(options);
      } catch (err) {
        lastErr = err;
        const canRetry = err?.retryable === true && attempt < attempts && this._canReplayBody(options);
        if (!canRetry) throw err;
        await new Promise((resolve) => setTimeout(resolve, this.retryDelayMs * attempt));
      }
    }
    throw lastErr;
  }

  _canReplayBody(options) {
    return !options.body || typeof options.bodyFactory === 'function' || Buffer.isBuffer(options.body) || typeof options.body === 'string' || options.body instanceof Uint8Array;
  }

  _requestOnce(options) {
    return new Promise((resolve, reject) => {
      const url = options.url ? new URL(options.url) : new URL(`${options.protocol || 'https:'}//${options.hostname}${options.port ? ':' + options.port : ''}${options.path || '/'}`);
      const lib = url.protocol === 'http:' ? http : https;
      const headers = { ...(options.headers || {}) };
      const req = lib.request({
        protocol: url.protocol,
        hostname: url.hostname,
        port: url.port || undefined,
        method: options.method || 'GET',
        path: url.pathname + url.search,
        headers,
        agent: url.protocol === 'http:' ? this.httpAgent : this.httpsAgent,
      });

      let settled = false;
      const timeoutMs = Number(options.timeoutMs ?? this.timeoutMs);
      const timer = timeoutMs > 0 ? setTimeout(() => {
        const err = new RNFSError(`HTTP request timed out after ${timeoutMs}ms`, { code: 'RNFS_HTTP_TIMEOUT', status: 504, retryable: true });
        req.destroy(err);
      }, timeoutMs) : null;

      const done = (fn, value) => {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        fn(value);
      };

      if (options.signal) {
        if (options.signal.aborted) {
          req.destroy(aborted());
        } else {
          options.signal.addEventListener('abort', () => req.destroy(aborted()), { once: true });
        }
      }

      req.on('response', async (res) => {
        const expect = options.expect || {};
        const okStatuses = new Set(expect.ok || [200, 201, 202, 204, 206, 207]);
        const retryableStatuses = new Set(expect.retryable || [408, 425, 429, 500, 502, 503, 504]);
        if (okStatuses.has(res.statusCode)) {
          done(resolve, { res, statusCode: res.statusCode, headers: res.headers });
          return;
        }
        const body = await drainStream(res, this.errorBodyLimit).catch(() => Buffer.alloc(0));
        const err = new RNFSError(`Unexpected HTTP status ${res.statusCode}`, {
          code: 'RNFS_HTTP_STATUS',
          status: res.statusCode,
          retryable: retryableStatuses.has(res.statusCode),
          details: { statusCode: res.statusCode, headers: res.headers, body: body.toString('utf8') },
        });
        done(reject, err);
      });

      req.on('error', (err) => {
        const retryable = ['ECONNRESET', 'ETIMEDOUT', 'EAI_AGAIN', 'ENOTFOUND'].includes(err?.code);
        done(reject, new RNFSError(err?.message || 'HTTP request failed', {
          code: err?.code || 'RNFS_HTTP_ERROR',
          status: retryable ? 503 : 500,
          retryable,
          cause: err,
        }));
      });

      const body = typeof options.bodyFactory === 'function' ? options.bodyFactory() : options.body;
      const readable = bodyToReadable(body);
      if (readable) {
        pipeline(readable, req).catch((err) => req.destroy(err));
      } else {
        req.end(body == null ? undefined : body);
      }
    });
  }

  async drain(res) {
    return drainStream(res, 0);
  }

  close() {
    this.httpAgent.destroy();
    this.httpsAgent.destroy();
  }
}
```

**Action**: Replace it with:

**Payload**:

```js
'use strict';

import http from 'node:http';
import https from 'node:https';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import { drainStream, isReadableStream } from '../utils/stream.js';
import { NetworkPolicy } from '../security/NetworkPolicy.js';
import { abortableSleep } from '../operation/Deadline.js';
import { DeliveryState } from '../operation/DeliveryState.js';
import { RNFSError, aborted, badRequest } from '../errors.js';

const SAFE_RETRY_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const IDEMPOTENT_METHODS = new Set(['GET', 'HEAD', 'OPTIONS', 'PUT', 'DELETE']);
const SENSITIVE_HEADER = /^(?:authorization|proxy-authorization|cookie|set-cookie|x-amz-security-token|x-goog-signature)$/i;

function bodyToReadable(body) {
  if (body == null) return null;
  if (isReadableStream(body)) return body;
  if (Buffer.isBuffer(body) || body instanceof Uint8Array || typeof body === 'string') return Readable.from([body]);
  throw badRequest('HTTP request body must be a readable stream, Buffer, string, or Uint8Array.');
}

function safeResponseHeaders(headers = {}) {
  const output = {};
  for (const [key, value] of Object.entries(headers || {})) {
    output[key] = SENSITIVE_HEADER.test(key) ? '[redacted]' : value;
  }
  return output;
}

function operationFrom(options) {
  return options.operation || options.context?.operationContext || null;
}

export class HttpClient {
  constructor(options = {}) {
    this.timeoutMs = Math.max(0, Number(options.timeoutMs || 30_000));
    this.retries = Math.max(0, Math.min(10, Number(options.retries ?? 1) || 0));
    this.retryDelayMs = Math.max(0, Number(options.retryDelayMs || 100));
    this.maxRetryDelayMs = Math.max(this.retryDelayMs, Number(options.maxRetryDelayMs || 5_000));
    this.errorBodyLimit = Math.max(1024, Number(options.errorBodyLimit || 64 * 1024));
    this.retryAmbiguousWrites = options.retryAmbiguousWrites === true;
    this.networkPolicy = options.networkPolicy instanceof NetworkPolicy
      ? options.networkPolicy
      : new NetworkPolicy(options.networkPolicy || options.network || {});
    const maxSockets = Math.max(1, Number(options.maxSockets) || 256);
    const maxFreeSockets = Math.max(0, Number(options.maxFreeSockets) || 32);
    this.httpAgent = options.httpAgent || new http.Agent({
      keepAlive: options.keepAlive !== false,
      maxSockets,
      maxFreeSockets,
      timeout: Math.max(0, Number(options.socketTimeoutMs || 0)),
    });
    this.httpsAgent = options.httpsAgent || new https.Agent({
      keepAlive: options.keepAlive !== false,
      maxSockets,
      maxFreeSockets,
      timeout: Math.max(0, Number(options.socketTimeoutMs || 0)),
      rejectUnauthorized: options.rejectUnauthorized !== false,
    });
    this.closed = false;
  }

  async request(options = {}) {
    if (this.closed) throw new RNFSError('HTTP client is closed.', { code: 'RNFS_HTTP_CLOSED', status: 503 });
    const attempts = Math.max(1, Number(options.attempts || (Number(options.retries ?? this.retries) + 1)));
    let lastError;
    for (let attempt = 1; attempt <= attempts; attempt++) {
      try {
        return await this._requestOnce({ ...options, attempt });
      } catch (error) {
        lastError = error;
        if (!this._canRetry(error, options, attempt, attempts)) throw error;
        const exponentialDelay = this.retryDelayMs * (2 ** (attempt - 1));
        const providerDelay = Number(error?.retryAfterMs);
        const boundedBaseDelay = Math.min(
          this.maxRetryDelayMs,
          Number.isFinite(providerDelay) && providerDelay >= 0 ? providerDelay : exponentialDelay,
        );
        const jitter = providerDelay > 0
          ? 0
          : Math.floor(Math.random() * Math.max(1, Math.floor(boundedBaseDelay / 4)));
        await abortableSleep(boundedBaseDelay + jitter, {
          signal: options.signal,
          phase: 'http-retry-backoff',
        });
      }
    }
    throw lastError;
  }

  _canRetry(error, options, attempt, attempts) {
    if (attempt >= attempts || error?.retryable !== true || !this._canReplayBody(options)) return false;
    const method = String(options.method || 'GET').toUpperCase();
    if (SAFE_RETRY_METHODS.has(method)) return true;
    const explicitlyIdempotent = options.idempotent === true
      || (options.idempotencyKey && IDEMPOTENT_METHODS.has(method));
    if (!explicitlyIdempotent && options.retryUnsafe !== true) return false;
    const ambiguous = error?.delivery === DeliveryState.OUTCOME_UNKNOWN
      || error?.delivery === DeliveryState.POSSIBLY_EXECUTED
      || error?.delivery === DeliveryState.WRITTEN;
    if (ambiguous && !(options.retryAmbiguousWrites ?? this.retryAmbiguousWrites)) return false;
    return true;
  }

  _canReplayBody(options) {
    return !options.body
      || typeof options.bodyFactory === 'function'
      || Buffer.isBuffer(options.body)
      || typeof options.body === 'string'
      || options.body instanceof Uint8Array;
  }

  async _requestOnce(options) {
    const url = options.url
      ? new URL(options.url)
      : new URL(`${options.protocol || 'https:'}//${options.hostname}${options.port ? `:${options.port}` : ''}${options.path || '/'}`);
    const network = await this.networkPolicy.authorize(url);
    const lib = url.protocol === 'http:' ? http : https;
    const operation = operationFrom(options);
    const method = String(options.method || 'GET').toUpperCase();

    return await new Promise((resolve, reject) => {
      const headers = { ...(options.headers || {}) };
      let settled = false;
      let response = null;
      let requestFinished = false;
      let abortListener = null;
      let bodyPromise = Promise.resolve();

      const req = lib.request({
        protocol: url.protocol,
        hostname: url.hostname,
        port: url.port || undefined,
        method,
        path: url.pathname + url.search,
        headers,
        agent: url.protocol === 'http:' ? this.httpAgent : this.httpsAgent,
        lookup: network.lookup,
        servername: netServername(url.hostname),
        rejectUnauthorized: options.rejectUnauthorized !== false,
      });

      const cleanupAbort = () => {
        if (abortListener && options.signal) options.signal.removeEventListener('abort', abortListener);
        abortListener = null;
      };
      const settle = (fn, value, { keepAbort = false } = {}) => {
        if (settled) return;
        settled = true;
        if (!keepAbort) cleanupAbort();
        fn(value);
      };

      const timeoutMs = Math.max(0, Number(options.timeoutMs ?? this.timeoutMs));
      if (timeoutMs > 0) {
        req.setTimeout(timeoutMs, () => {
          const error = new RNFSError(`HTTP socket was idle for ${timeoutMs}ms.`, {
            code: 'RNFS_HTTP_TIMEOUT',
            status: 504,
            retryable: true,
            operation,
            delivery: requestFinished ? DeliveryState.OUTCOME_UNKNOWN : operation?.delivery,
          });
          req.destroy(error);
          response?.destroy?.(error);
        });
      }

      if (options.signal) {
        abortListener = () => {
          const reason = options.signal.reason instanceof Error ? options.signal.reason : aborted();
          req.destroy(reason);
          response?.destroy?.(reason);
        };
        if (options.signal.aborted) queueMicrotask(abortListener);
        else options.signal.addEventListener('abort', abortListener, { once: true });
      }

      req.once('finish', () => {
        requestFinished = true;
        if (!SAFE_RETRY_METHODS.has(method)) operation?.markDelivery?.(DeliveryState.WRITTEN);
      });

      req.on('response', async (res) => {
        response = res;
        const lifecycleCleanup = () => cleanupAbort();
        res.once('end', lifecycleCleanup);
        res.once('close', lifecycleCleanup);
        const expect = options.expect || {};
        const okStatuses = new Set(expect.ok || [200, 201, 202, 204, 206, 207]);
        const retryableStatuses = new Set(expect.retryable || [408, 425, 429, 500, 502, 503, 504]);

        if (okStatuses.has(res.statusCode)) {
          try {
            await bodyPromise;
            operation?.markDelivery?.(DeliveryState.ACKNOWLEDGED);
            settle(resolve, { res, statusCode: res.statusCode, headers: res.headers, network }, { keepAbort: true });
          } catch (error) {
            res.resume();
            settle(reject, this._networkError(error, operation, requestFinished));
          }
          return;
        }

        operation?.markDelivery?.(DeliveryState.SERVER_REJECTED);
        const body = await drainStream(res, this.errorBodyLimit, { truncate: true }).catch(() => Buffer.alloc(0));
        const retryAfter = parseRetryAfter(res.headers['retry-after']);
        const error = new RNFSError(`Unexpected HTTP status ${res.statusCode}`, {
          code: 'RNFS_HTTP_STATUS',
          status: res.statusCode,
          retryable: retryableStatuses.has(res.statusCode),
          retryAfterMs: retryAfter,
          operation,
          delivery: DeliveryState.SERVER_REJECTED,
          details: {
            statusCode: res.statusCode,
            headers: safeResponseHeaders(res.headers),
            body: body.toString('utf8'),
          },
        });
        settle(reject, error);
      });

      req.on('error', (error) => {
        if (settled) return;
        const normalized = this._networkError(error, operation, requestFinished);
        settle(reject, normalized);
      });

      try {
        const body = typeof options.bodyFactory === 'function' ? options.bodyFactory(options.attempt || 1) : options.body;
        const readable = bodyToReadable(body);
        if (readable) {
          bodyPromise = (options.signal ? pipeline(readable, req, { signal: options.signal }) : pipeline(readable, req))
            .catch((error) => {
              if (!req.destroyed) req.destroy(error);
              throw error;
            });
          bodyPromise.catch(() => {});
        } else {
          req.end();
        }
      } catch (error) {
        req.destroy(error);
      }
    });
  }

  _networkError(error, operation, requestFinished) {
    if (error instanceof RNFSError) {
      if (requestFinished && error.delivery == null) error.delivery = DeliveryState.OUTCOME_UNKNOWN;
      error.withOperation?.(operation, { delivery: error.delivery || operation?.delivery });
      return error;
    }
    if (error?.name === 'AbortError' || error?.code === 'ABORT_ERR') {
      const reason = operation?.signal?.reason;
      if (reason instanceof Error) return reason;
      return aborted(error?.message || 'HTTP request aborted');
    }
    const retryable = ['ECONNRESET', 'ETIMEDOUT', 'EAI_AGAIN', 'ENOTFOUND', 'ECONNREFUSED', 'EPIPE'].includes(error?.code);
    const delivery = requestFinished ? DeliveryState.OUTCOME_UNKNOWN : operation?.delivery;
    operation?.markDelivery?.(requestFinished ? DeliveryState.OUTCOME_UNKNOWN : operation?.delivery);
    return new RNFSError(error?.message || 'HTTP request failed', {
      code: error?.code || 'RNFS_HTTP_ERROR',
      status: retryable ? 503 : 500,
      retryable,
      cause: error,
      operation,
      delivery,
    });
  }

  async drain(res) {
    return drainStream(res, 0);
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    this.httpAgent.destroy();
    this.httpsAgent.destroy();
  }
}

function parseRetryAfter(value) {
  if (value == null) return null;
  const seconds = Number(value);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
  const date = Date.parse(String(value));
  return Number.isFinite(date) ? Math.max(0, date - Date.now()) : null;
}

function netServername(hostname) {
  return /^[0-9a-f:.]+$/i.test(String(hostname)) ? undefined : hostname;
}
```

## Change 21: `src/fs/src/fs/http/index.js`

**File**: `src/fs/src/fs/http/index.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';
export { HttpClient } from './HttpClient.js';
```

## Change 22: `src/fs/src/fs/index.js`

**File**: `src/fs/src/fs/index.js`

**Anchor**: Locate this exact line or block:

```js
'use strict';

import { createRNFS } from './RNFS.js';

export { RNFS, createRNFS } from './RNFS.js';
export { RNFSServiceProvider } from './RNFSServiceProvider.js';
export * from './errors.js';
export * from './uri.js';
export * from './drivers/index.js';
export { MemoryMetadata } from './metadata/MemoryMetadata.js';
export { RawMongoMetadata } from './metadata/RawMongoMetadata.js';
export { PolicyEngine } from './security/PolicyEngine.js';
export { Metrics } from './observability/Metrics.js';
export { AuditLogger } from './observability/AuditLogger.js';

export default createRNFS;
```

**Action**: Replace it with:

**Payload**:

```js
'use strict';

import { createRNFS } from './RNFS.js';

export { RNFS, createRNFS, DRIVER_ALIASES, DRIVER_FACTORIES } from './RNFS.js';
export {
  RNFSServiceProvider,
  RNFSServiceProvider as FileSystemServiceProvider,
  RawNodeStorageManager,
  RawNodeStorageDisk,
  RawNodeTenantStorageManager,
} from './RNFSServiceProvider.js';
export { Storage, Files, FileSystem, setFilesystemFacadeApplication, clearFilesystemFacadeApplication } from './facades.js';
export * from './errors.js';
export * from './uri.js';
export * from './drivers/index.js';
export * from './contracts/index.js';
export * from './operation/index.js';
export * from './consistency/index.js';
export { MemoryMetadata } from './metadata/MemoryMetadata.js';
export { RawMongoMetadata } from './metadata/RawMongoMetadata.js';
export { PolicyEngine } from './security/PolicyEngine.js';
export { NetworkPolicy, isPrivateNetworkAddress } from './security/NetworkPolicy.js';
export { Metrics } from './observability/Metrics.js';
export { AuditLogger } from './observability/AuditLogger.js';
export { parseBytes, formatBytes } from './utils/bytes.js';

export default createRNFS;
```

## Change 23: `src/fs/src/fs/metadata/MemoryMetadata.js`

**File**: `src/fs/src/fs/metadata/MemoryMetadata.js`

**Anchor**: Locate this exact line or block:

```js
'use strict';

import { randomId } from '../utils/crypto.js';

function nowIso() { return new Date().toISOString(); }

export class MemoryMetadata {
  constructor() {
    this.byUri = new Map();
    this.byId = new Map();
  }

  async upsert(record) {
    const prev = this.byUri.get(record.uri) || null;
    const inodeId = record.inodeId || prev?.inodeId || randomId(12);
    const doc = {
      ...prev,
      ...record,
      inodeId,
      createdAt: prev?.createdAt || record.createdAt || nowIso(),
      updatedAt: nowIso(),
    };
    this.byUri.set(doc.uri, doc);
    this.byId.set(inodeId, doc);
    return { ...doc };
  }

  async getByURI(uri) {
    const doc = this.byUri.get(uri);
    return doc ? { ...doc } : null;
  }

  async removeByURI(uri) {
    const doc = this.byUri.get(uri);
    if (!doc) return false;
    this.byUri.delete(uri);
    this.byId.delete(doc.inodeId);
    return true;
  }

  async search(filter = {}) {
    const out = [];
    for (const doc of this.byUri.values()) {
      if (filter.ownerId && doc.ownerId !== filter.ownerId) continue;
      if (filter.contentType && doc.contentType !== filter.contentType) continue;
      if (filter.mount && doc.mount !== filter.mount) continue;
      if (filter.scheme && doc.scheme !== filter.scheme) continue;
      if (filter.prefix && !String(doc.path || '').startsWith(filter.prefix)) continue;
      if (filter.tags && !filter.tags.every((t) => (doc.tags || []).includes(t))) continue;
      out.push({ ...doc });
    }
    return out;
  }

  async close() {}
}
```

**Action**: Replace it with:

**Payload**:

```js
'use strict';

import { randomId } from '../utils/crypto.js';
import { conflict, tooLarge } from '../errors.js';
import {
  cloneMetadataRecord,
  normalizeMetadataRecord,
  normalizeSearchOptions,
  projectRecord,
} from './record.js';

function nowIso() { return new Date().toISOString(); }

export class MemoryMetadata {
  constructor(options = {}) {
    this.options = options || {};
    this.maxRecords = Math.max(1, Number(options.maxRecords || 100_000));
    this.maxScan = Math.max(1, Number(options.maxScan || 100_000));
    this.byUri = new Map();
    this.byId = new Map();
    this.closed = false;
  }

  async upsert(record, options = {}) {
    this._assertOpen();
    const previous = this.byUri.get(record.uri) || null;
    const expectedRevision = options.expectedRevision ?? record.expectedRevision;
    if (expectedRevision != null && Number(previous?.metadataRevision || 0) !== Number(expectedRevision)) {
      throw Object.assign(conflict('RNFS metadata revision conflict', {
        uri: record.uri,
        expectedRevision: Number(expectedRevision),
        actualRevision: Number(previous?.metadataRevision || 0),
      }), { code: 'RNFS_METADATA_REVISION_CONFLICT' });
    }
    if (!previous && this.byUri.size >= this.maxRecords) {
      throw tooLarge('RNFS in-memory metadata record limit reached', { maxRecords: this.maxRecords });
    }
    const inodeId = record.inodeId || previous?.inodeId || randomId(12);
    const normalized = normalizeMetadataRecord({
      ...previous,
      ...record,
      inodeId,
      metadataRevision: Number(previous?.metadataRevision || 0) + 1,
      createdAt: previous?.createdAt || record.createdAt || nowIso(),
      updatedAt: nowIso(),
    }, this.options);
    this.byUri.set(normalized.uri, normalized);
    this.byId.set(inodeId, normalized);
    return cloneMetadataRecord(normalized);
  }

  async getByURI(uri, options = {}) {
    this._assertOpen();
    const record = this.byUri.get(String(uri));
    return record ? projectRecord(record, options.projection) : null;
  }

  async getManyByURI(uris = [], options = {}) {
    this._assertOpen();
    const output = [];
    for (const uri of uris) {
      const record = this.byUri.get(String(uri));
      output.push(record ? projectRecord(record, options.projection) : null);
    }
    return output;
  }

  async removeByURI(uri, options = {}) {
    this._assertOpen();
    const record = this.byUri.get(String(uri));
    if (!record) return false;
    if (options.expectedRevision != null && Number(record.metadataRevision) !== Number(options.expectedRevision)) {
      throw Object.assign(conflict('RNFS metadata revision conflict', {
        uri,
        expectedRevision: Number(options.expectedRevision),
        actualRevision: Number(record.metadataRevision),
      }), { code: 'RNFS_METADATA_REVISION_CONFLICT' });
    }
    this.byUri.delete(String(uri));
    this.byId.delete(record.inodeId);
    return true;
  }

  async search(filter = {}, options = {}) {
    const page = await this.searchPage(filter, options);
    const rows = page.items;
    Object.defineProperties(rows, {
      nextCursor: { value: page.nextCursor, enumerable: false },
      truncated: { value: page.truncated, enumerable: false },
    });
    return rows;
  }

  async searchPage(filter = {}, options = {}) {
    this._assertOpen();
    const query = normalizeSearchOptions({ ...options, maxLimit: this.options.maxSearchLimit || 1000 });
    const ordered = [...this.byUri.values()].sort((left, right) => left.uri.localeCompare(right.uri));
    const output = [];
    let scanned = 0;
    let nextCursor = null;
    let lastIncludedUri = null;
    for (const record of ordered) {
      if (++scanned > this.maxScan) throw tooLarge('RNFS metadata search exceeded scan budget', { maxScan: this.maxScan });
      if (query.cursor && record.uri <= query.cursor) continue;
      if (!matches(record, filter)) continue;
      if (output.length >= query.limit) { nextCursor = lastIncludedUri; break; }
      output.push(projectRecord(record, query.projection));
      lastIncludedUri = record.uri;
    }
    return {
      items: output,
      nextCursor,
      truncated: nextCursor !== null,
    };
  }

  async count(filter = {}) {
    this._assertOpen();
    let count = 0;
    let scanned = 0;
    for (const record of this.byUri.values()) {
      if (++scanned > this.maxScan) throw tooLarge('RNFS metadata count exceeded scan budget', { maxScan: this.maxScan });
      if (matches(record, filter)) count++;
    }
    return count;
  }

  async upsertMany(records = [], options = {}) {
    const output = [];
    for (const record of records) output.push(await this.upsert(record, options));
    return output;
  }

  async removeManyByURI(uris = [], options = {}) {
    let removed = 0;
    for (const uri of uris) if (await this.removeByURI(uri, options)) removed++;
    return removed;
  }

  async ensureIndexes() { return { ok: true, driver: 'memory' }; }
  async health() { return { ok: !this.closed, state: this.closed ? 'closed' : 'ready', records: this.byUri.size }; }
  async close() { this.closed = true; }

  _assertOpen() {
    if (this.closed) throw Object.assign(new Error('RNFS metadata adapter is closed'), { code: 'RNFS_METADATA_CLOSED' });
  }
}

function matches(record, filter) {
  if (filter.ownerId && record.ownerId !== filter.ownerId) return false;
  if (filter.tenantId && record.tenantId !== filter.tenantId) return false;
  if (filter.contentType && record.contentType !== filter.contentType) return false;
  if (filter.mount && record.mount !== filter.mount) return false;
  if (filter.scheme && record.scheme !== filter.scheme) return false;
  if (filter.status && record.status !== filter.status) return false;
  if (filter.prefix && !String(record.path || '').startsWith(String(filter.prefix))) return false;
  if (filter.tags && !filter.tags.every((tag) => (record.tags || []).includes(tag))) return false;
  return true;
}
```

## Change 24: `src/fs/src/fs/metadata/RawMongoMetadata.js`

**File**: `src/fs/src/fs/metadata/RawMongoMetadata.js`

**Anchor**: Locate this exact line or block:

```js
'use strict';

export class RawMongoMetadata {
  constructor({ client, database = 'rawnode', collection = 'rnfs_objects' } = {}) {
    if (!client) throw new Error('[RNFS] RawMongoMetadata requires client');
    this.client = client;
    this.database = database;
    this.collection = collection;
  }

  _collection() {
    if (typeof this.client.collection === 'function') return this.client.collection(this.collection, this.database);
    if (typeof this.client.table === 'function') return this.client.table(this.collection);
    throw new Error('[RNFS] RawMongo client must expose collection(name, db) or table(name)');
  }

  async upsert(record) {
    const col = this._collection();
    if (typeof col.updateOne === 'function') {
      await col.updateOne({ uri: record.uri }, { $set: record }, { upsert: true });
      return col.findOne({ uri: record.uri });
    }
    if (typeof col.findOneAndUpdate === 'function') {
      return col.findOneAndUpdate({ uri: record.uri }, { $set: record }, { upsert: true, returnDocument: 'after' });
    }
    throw new Error('[RNFS] RawMongo collection does not support updateOne/findOneAndUpdate');
  }

  async getByURI(uri) {
    const col = this._collection();
    if (typeof col.findOne === 'function') return col.findOne({ uri });
    if (typeof col.where === 'function') return col.where('uri', uri).first();
    return null;
  }

  async removeByURI(uri) {
    const col = this._collection();
    if (typeof col.deleteOne === 'function') {
      const res = await col.deleteOne({ uri });
      return !!res.deletedCount;
    }
    if (typeof col.where === 'function') return col.where('uri', uri).delete();
    return false;
  }

  async search(filter = {}) {
    const q = {};
    if (filter.ownerId) q.ownerId = filter.ownerId;
    if (filter.contentType) q.contentType = filter.contentType;
    if (filter.mount) q.mount = filter.mount;
    if (filter.scheme) q.scheme = filter.scheme;
    if (filter.tags) q.tags = { $all: filter.tags };
    if (filter.prefix) q.path = { $regex: '^' + String(filter.prefix).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') };
    const col = this._collection();
    const cursor = col.find(q);
    if (cursor && typeof cursor.toArray === 'function') return cursor.toArray();
    return cursor || [];
  }

  async ensureIndexes() {
    const col = this._collection();
    if (typeof col.createIndex === 'function') {
      await col.createIndex({ uri: 1 }, { unique: true });
      await col.createIndex({ ownerId: 1 });
      await col.createIndex({ tags: 1 });
      await col.createIndex({ scheme: 1, mount: 1, path: 1 });
    }
  }

  async close() {}
}
```

**Action**: Replace it with:

**Payload**:

```js
'use strict';

import { conflict } from '../errors.js';
import {
  normalizeMetadataRecord,
  normalizeSearchOptions,
  projectRecord,
} from './record.js';

function nowIso() { return new Date().toISOString(); }
function regexEscape(value) { return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

export class RawMongoMetadata {
  constructor({ client, database = 'rawnode', collection = 'rnfs_objects', ...options } = {}) {
    if (!client) throw new Error('[RNFS] RawMongoMetadata requires client');
    this.client = client;
    this.database = database;
    this.collection = collection;
    this.options = options;
    this.maxSearchLimit = Math.max(1, Number(options.maxSearchLimit || 1000));
    this.closed = false;
  }

  _collection() {
    if (typeof this.client.collection === 'function') return this.client.collection(this.collection, this.database);
    if (typeof this.client.table === 'function') return this.client.table(this.collection);
    throw new Error('[RNFS] RawMongo client must expose collection(name, db) or table(name)');
  }

  async upsert(record, options = {}) {
    this._assertOpen();
    const collection = this._collection();
    const current = await this.getByURI(record.uri);
    const expectedRevision = options.expectedRevision ?? record.expectedRevision;
    if (expectedRevision != null && Number(current?.metadataRevision || 0) !== Number(expectedRevision)) {
      throw revisionConflict(record.uri, expectedRevision, current?.metadataRevision || 0);
    }
    const normalized = normalizeMetadataRecord({
      ...current,
      ...record,
      metadataRevision: Number(current?.metadataRevision || 0) + 1,
      createdAt: current?.createdAt || record.createdAt || nowIso(),
      updatedAt: nowIso(),
    }, this.options);
    delete normalized.expectedRevision;

    const filter = expectedRevision == null
      ? { uri: normalized.uri }
      : { uri: normalized.uri, metadataRevision: Number(expectedRevision) };
    if (typeof collection.findOneAndUpdate === 'function') {
      const result = await collection.findOneAndUpdate(filter, { $set: normalized }, {
        upsert: current == null,
        returnDocument: 'after',
      });
      const value = result?.value ?? result;
      if (!value) throw revisionConflict(normalized.uri, expectedRevision, current?.metadataRevision || 0);
      return value;
    }
    if (typeof collection.updateOne === 'function') {
      const result = await collection.updateOne(filter, { $set: normalized }, { upsert: current == null });
      if (expectedRevision != null && Number(result?.matchedCount || 0) === 0) {
        throw revisionConflict(normalized.uri, expectedRevision, current?.metadataRevision || 0);
      }
      return await collection.findOne({ uri: normalized.uri });
    }
    throw new Error('[RNFS] RawMongo collection does not support updateOne/findOneAndUpdate');
  }

  async getByURI(uri, options = {}) {
    this._assertOpen();
    const collection = this._collection();
    if (typeof collection.findOne === 'function') return collection.findOne({ uri: String(uri) }, options);
    if (typeof collection.where === 'function') return collection.where('uri', String(uri)).first();
    return null;
  }

  async getManyByURI(uris = [], options = {}) {
    this._assertOpen();
    const values = [...new Set(uris.map(String))];
    if (!values.length) return [];
    const collection = this._collection();
    if (typeof collection.find === 'function') {
      let cursor = collection.find({ uri: { $in: values } }, options.projection ? { projection: options.projection } : undefined);
      cursor = applyLimit(cursor, values.length);
      const rows = await toArrayBounded(cursor, values.length);
      const map = new Map(rows.map((row) => [row.uri, row]));
      return uris.map((uri) => map.get(String(uri)) || null);
    }
    return Promise.all(uris.map((uri) => this.getByURI(uri, options)));
  }

  async removeByURI(uri, options = {}) {
    this._assertOpen();
    const collection = this._collection();
    const filter = { uri: String(uri) };
    if (options.expectedRevision != null) filter.metadataRevision = Number(options.expectedRevision);
    if (typeof collection.deleteOne === 'function') {
      const result = await collection.deleteOne(filter);
      if (options.expectedRevision != null && Number(result?.deletedCount || 0) === 0) {
        const current = await this.getByURI(uri);
        if (current) throw revisionConflict(uri, options.expectedRevision, current.metadataRevision);
      }
      return Number(result?.deletedCount || 0) > 0;
    }
    if (typeof collection.where === 'function') return collection.where('uri', String(uri)).delete();
    return false;
  }

  async search(filter = {}, options = {}) {
    const page = await this.searchPage(filter, options);
    const rows = page.items;
    Object.defineProperties(rows, {
      nextCursor: { value: page.nextCursor, enumerable: false },
      truncated: { value: page.truncated, enumerable: false },
    });
    return rows;
  }

  async searchPage(filter = {}, options = {}) {
    this._assertOpen();
    const query = normalizeSearchOptions({ ...options, maxLimit: this.maxSearchLimit });
    const mongoQuery = buildQuery(filter, query.cursor);
    const collection = this._collection();
    const internalProjection = query.projection ? { ...query.projection, uri: 1 } : null;
    let cursor = collection.find(mongoQuery, internalProjection ? { projection: internalProjection } : undefined);
    if (typeof cursor?.sort === 'function') cursor = cursor.sort({ uri: 1 });
    cursor = applyLimit(cursor, query.limit + 1);
    const rows = await toArrayBounded(cursor, query.limit + 1);
    const truncated = rows.length > query.limit;
    const pageRows = truncated ? rows.slice(0, query.limit) : rows;
    const nextCursor = truncated ? pageRows.at(-1)?.uri || null : null;
    return {
      items: query.projection ? pageRows.map((record) => projectRecord(record, query.projection)) : pageRows,
      nextCursor,
      truncated,
    };
  }

  async count(filter = {}) {
    this._assertOpen();
    const collection = this._collection();
    const query = buildQuery(filter, null);
    if (typeof collection.countDocuments === 'function') return Number(await collection.countDocuments(query));
    const page = await this.searchPage(filter, { limit: this.maxSearchLimit });
    return page.items.length;
  }

  async upsertMany(records = [], options = {}) {
    const output = [];
    for (const record of records) output.push(await this.upsert(record, options));
    return output;
  }

  async removeManyByURI(uris = [], options = {}) {
    let removed = 0;
    for (const uri of uris) if (await this.removeByURI(uri, options)) removed++;
    return removed;
  }

  async ensureIndexes() {
    this._assertOpen();
    const collection = this._collection();
    if (typeof collection.createIndex !== 'function') return { ok: false, reason: 'createIndex unavailable' };
    await collection.createIndex({ uri: 1 }, { unique: true, name: 'rnfs_objects_uri' });
    await collection.createIndex({ inodeId: 1 }, { unique: true, sparse: true, name: 'rnfs_objects_inode' });
    await collection.createIndex({ tenantId: 1, mount: 1, path: 1 }, { name: 'rnfs_objects_tenant_mount_path' });
    await collection.createIndex({ ownerId: 1, updatedAt: -1 }, { name: 'rnfs_objects_owner_updated', sparse: true });
    await collection.createIndex({ tags: 1 }, { name: 'rnfs_objects_tags', sparse: true });
    await collection.createIndex({ scheme: 1, mount: 1, path: 1 }, { name: 'rnfs_objects_mount_path' });
    await collection.createIndex({ status: 1, updatedAt: 1 }, { name: 'rnfs_objects_status_updated', sparse: true });
    return { ok: true };
  }

  async health() {
    try {
      this._assertOpen();
      await this.getByURI('rnfs://health/__missing__');
      return { ok: true, state: 'ready', database: this.database, collection: this.collection };
    } catch (error) {
      return { ok: false, state: this.closed ? 'closed' : 'unavailable', error: error?.message || String(error) };
    }
  }

  async close() { this.closed = true; }
  _assertOpen() {
    if (this.closed) throw Object.assign(new Error('RNFS RawMongo metadata adapter is closed'), { code: 'RNFS_METADATA_CLOSED' });
  }
}

function buildQuery(filter, cursor) {
  const query = {};
  if (filter.ownerId) query.ownerId = filter.ownerId;
  if (filter.tenantId) query.tenantId = filter.tenantId;
  if (filter.contentType) query.contentType = filter.contentType;
  if (filter.mount) query.mount = filter.mount;
  if (filter.scheme) query.scheme = filter.scheme;
  if (filter.status) query.status = filter.status;
  if (filter.tags) query.tags = { $all: filter.tags };
  if (filter.prefix) query.path = { $regex: `^${regexEscape(filter.prefix)}` };
  if (cursor) query.uri = { $gt: cursor };
  return query;
}

function applyLimit(cursor, limit) {
  if (cursor && typeof cursor.limit === 'function') return cursor.limit(limit);
  return cursor;
}

async function toArrayBounded(cursor, limit) {
  if (cursor && typeof cursor.toArray === 'function') {
    const rows = await cursor.toArray();
    return rows.slice(0, limit);
  }
  const output = [];
  if (cursor && typeof cursor[Symbol.asyncIterator] === 'function') {
    for await (const row of cursor) {
      output.push(row);
      if (output.length >= limit) break;
    }
    return output;
  }
  return Array.isArray(cursor) ? cursor.slice(0, limit) : [];
}

function revisionConflict(uri, expected, actual) {
  return Object.assign(conflict('RNFS metadata revision conflict', {
    uri,
    expectedRevision: expected == null ? null : Number(expected),
    actualRevision: Number(actual || 0),
  }), { code: 'RNFS_METADATA_REVISION_CONFLICT' });
}
```

## Change 25: `src/fs/src/fs/metadata/index.js`

**File**: `src/fs/src/fs/metadata/index.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';
export { MemoryMetadata } from './MemoryMetadata.js';
export { RawMongoMetadata } from './RawMongoMetadata.js';
export { normalizeMetadataRecord, cloneMetadataRecord, normalizeSearchOptions, projectRecord } from './record.js';
```

## Change 26: `src/fs/src/fs/metadata/record.js`

**File**: `src/fs/src/fs/metadata/record.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import { badRequest, tooLarge } from '../errors.js';
import { parseBytes } from '../utils/bytes.js';

const BLOCKED_KEYS = new Set(['__proto__', 'prototype', 'constructor']);

function cloneSafe(value, depth = 0, limits = {}, seen = new WeakSet()) {
  if (depth > (limits.maxDepth ?? 16)) throw tooLarge('RNFS metadata nesting is too deep');
  if (value == null || typeof value === 'boolean' || typeof value === 'number' || typeof value === 'string') return value;
  if (value instanceof Date) return value.toISOString();
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) {
    if (value.byteLength > parseBytes(limits.maxBinaryBytes, 64 * 1024)) throw tooLarge('RNFS metadata binary value is too large');
    return Buffer.from(value).toString('base64');
  }
  if (typeof value !== 'object') return String(value);
  if (seen.has(value)) throw badRequest('RNFS metadata must not contain cycles');
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      if (value.length > (limits.maxArrayItems ?? 1000)) throw tooLarge('RNFS metadata array is too large');
      return value.map((entry) => cloneSafe(entry, depth + 1, limits, seen));
    }
    const output = Object.create(null);
    const entries = Object.entries(value);
    if (entries.length > (limits.maxKeys ?? 1000)) throw tooLarge('RNFS metadata object has too many keys');
    for (const [key, entry] of entries) {
      if (BLOCKED_KEYS.has(key)) throw badRequest(`RNFS metadata key '${key}' is not allowed`);
      output[key] = cloneSafe(entry, depth + 1, limits, seen);
    }
    return output;
  } finally {
    // `seen` tracks only the active recursion path. Reusing the same object in
    // two sibling fields is valid metadata and is not a cycle.
    seen.delete(value);
  }
}

function normalizeTags(tags, options) {
  const values = Array.isArray(tags) ? tags : tags == null ? [] : [tags];
  const maxTags = Math.max(0, Number(options.maxTags ?? 64));
  if (values.length > maxTags) throw tooLarge(`RNFS metadata exceeds maxTags=${maxTags}`);
  const maxTagBytes = Math.max(1, Number(options.maxTagBytes ?? 256));
  const output = [];
  const seen = new Set();
  for (const value of values) {
    const tag = String(value).trim();
    if (!tag || seen.has(tag)) continue;
    if (Buffer.byteLength(tag) > maxTagBytes) throw tooLarge(`RNFS metadata tag exceeds ${maxTagBytes} bytes`);
    seen.add(tag);
    output.push(tag);
  }
  return output;
}

export function normalizeMetadataRecord(record, options = {}) {
  if (!record || typeof record !== 'object') throw badRequest('RNFS metadata record must be an object');
  if (!record.uri || typeof record.uri !== 'string') throw badRequest('RNFS metadata record requires uri');
  const limits = {
    maxDepth: options.maxDepth,
    maxKeys: options.maxKeys,
    maxArrayItems: options.maxArrayItems,
    maxBinaryBytes: options.maxBinaryBytes,
  };
  const normalized = cloneSafe(record, 0, limits);
  normalized.tags = normalizeTags(record.tags, options);
  normalized.metadataRevision = Math.max(1, Number(record.metadataRevision || 1));
  const maximum = Math.max(1024, parseBytes(options.maxRecordBytes, 256 * 1024));
  const bytes = Buffer.byteLength(JSON.stringify(normalized));
  if (bytes > maximum) throw tooLarge(`RNFS metadata record exceeds ${maximum} bytes`, { bytes, maximum });
  return normalized;
}

export function cloneMetadataRecord(record) {
  if (!record) return null;
  return structuredClone(record);
}

export function normalizeSearchOptions(options = {}) {
  const projection = Array.isArray(options.projection)
    ? Object.fromEntries(options.projection.map((key) => [String(key), 1]))
    : options.projection && typeof options.projection === 'object'
      ? { ...options.projection }
      : null;
  return {
    limit: Math.max(1, Math.min(Number(options.maxLimit || 1000), Number(options.limit || 100))),
    cursor: options.cursor == null ? null : String(options.cursor),
    projection,
  };
}

export function projectRecord(record, projection) {
  if (!projection) return cloneMetadataRecord(record);
  const include = Object.entries(projection).filter(([, value]) => value).map(([key]) => key);
  if (!include.length) return cloneMetadataRecord(record);
  const output = {};
  for (const key of include) if (Object.prototype.hasOwnProperty.call(record, key)) output[key] = structuredClone(record[key]);
  return output;
}
```

## Change 27: `src/fs/src/fs/observability/AuditLogger.js`

**File**: `src/fs/src/fs/observability/AuditLogger.js`

**Anchor**: Locate this exact line or block:

```js
'use strict';

import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

function nowIso() { return new Date().toISOString(); }

function hashPayload(prevHash, payload) {
  return crypto.createHash('sha256')
    .update(prevHash)
    .update('\n')
    .update(JSON.stringify(payload))
    .digest('hex');
}

export class AuditLogger {
  constructor({ dir = './storage/logs/rnfs', enabled = true, logger = console } = {}) {
    this.dir = dir;
    this.enabled = enabled !== false;
    this.logger = logger || console;
    this.stateFile = path.join(dir, 'audit.state.json');
    this.logFile = path.join(dir, 'audit.log');
    this.prevHash = '0'.repeat(64);
    this._ready = false;
    this._queue = Promise.resolve();
  }

  async init() {
    if (!this.enabled || this._ready) return;
    await fsp.mkdir(this.dir, { recursive: true });
    try {
      const state = JSON.parse(await fsp.readFile(this.stateFile, 'utf8'));
      if (typeof state.prevHash === 'string' && /^[a-f0-9]{64}$/i.test(state.prevHash)) {
        this.prevHash = state.prevHash;
      }
    } catch {}
    this._ready = true;
  }

  append(event) {
    if (!this.enabled) return Promise.resolve(null);
    const safeEvent = this._redact(event || {});
    this._queue = this._queue.then(() => this._appendNow(safeEvent)).catch((err) => {
      this.logger?.error?.('[RNFS:Audit] append failed', err);
    });
    return this._queue;
  }

  async flush() {
    await this._queue;
  }

  async verify() {
    if (!this.enabled) return { ok: true, entries: 0 };
    await this.init();
    let prev = '0'.repeat(64);
    let entries = 0;
    const stream = fs.createReadStream(this.logFile, { encoding: 'utf8' });
    let buf = '';
    for await (const chunk of stream) {
      buf += chunk;
      let idx;
      while ((idx = buf.indexOf('\n')) !== -1) {
        const line = buf.slice(0, idx);
        buf = buf.slice(idx + 1);
        if (!line.trim()) continue;
        const doc = JSON.parse(line);
        const { hash, ...payload } = doc;
        const expected = hashPayload(prev, payload);
        if (hash !== expected) return { ok: false, entries, expected, actual: hash };
        prev = hash;
        entries++;
      }
    }
    return { ok: true, entries, prevHash: prev };
  }

  async _appendNow(event) {
    await this.init();
    const payload = { ts: nowIso(), ...event };
    const hash = hashPayload(this.prevHash, payload);
    await fsp.appendFile(this.logFile, JSON.stringify({ ...payload, hash }) + '\n', 'utf8');
    this.prevHash = hash;
    await fsp.writeFile(this.stateFile, JSON.stringify({ prevHash: hash }), 'utf8');
    return hash;
  }

  _redact(event) {
    const out = { ...event };
    for (const k of Object.keys(out)) {
      if (/secret|token|password|key|credential/i.test(k)) out[k] = '[redacted]';
    }
    return out;
  }
}
```

**Action**: Replace it with:

**Payload**:

```js
'use strict';

import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { RNFSError, tooLarge } from '../errors.js';
import { parseBytes } from '../utils/bytes.js';

const SECRET_KEY = /(?:secret|token|password|private.?key|access.?key|credential|account.?key|authorization|cookie|signature|presign)/i;

function nowIso() { return new Date().toISOString(); }
function hashPayload(previousHash, payload) {
  return crypto.createHash('sha256').update(previousHash).update('\n').update(JSON.stringify(payload)).digest('hex');
}
function deferred() {
  let resolve; let reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}
function redact(value, depth = 0, seen = new WeakSet()) {
  if (depth > 8) return '[truncated]';
  if (value == null || typeof value === 'boolean' || typeof value === 'number') return value;
  if (typeof value === 'string') {
    const query = value.indexOf('?');
    const safe = query === -1 ? value : `${value.slice(0, query)}?[redacted]`;
    return safe.length > 4096 ? `${safe.slice(0, 4096)}…` : safe;
  }
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) return `[bytes:${value.byteLength}]`;
  if (value instanceof Error) return { name: value.name, code: value.code || null, message: value.message };
  if (typeof value !== 'object') return String(value);
  if (seen.has(value)) return '[circular]';
  seen.add(value);
  if (Array.isArray(value)) return value.slice(0, 100).map((entry) => redact(entry, depth + 1, seen));
  const output = {};
  for (const [key, entry] of Object.entries(value).slice(0, 100)) {
    output[key] = SECRET_KEY.test(key) ? '[redacted]' : redact(entry, depth + 1, seen);
  }
  return output;
}

export class AuditLogger {
  constructor(options = {}) {
    this.dir = options.dir || './storage/logs/rnfs';
    this.enabled = options.enabled !== false;
    this.logger = options.logger || console;
    this.stateFile = path.join(this.dir, options.stateFile || 'audit.state.json');
    this.logFile = path.join(this.dir, options.logFile || 'audit.log');
    this.maxQueueItems = Math.max(1, Number(options.maxQueueItems || options.maxQueued || 4096));
    this.maxQueueBytes = Math.max(1024, parseBytes(options.maxQueueBytes ?? options.maxQueuedBytes, 4 * 1024 * 1024));
    this.maxEventBytes = Math.max(256, parseBytes(options.maxEventBytes, 64 * 1024));
    this.maxLineBytes = Math.max(this.maxEventBytes, parseBytes(options.maxLineBytes, 128 * 1024));
    this.overflow = ['reject', 'drop', 'drop-oldest'].includes(options.overflow) ? options.overflow : 'reject';
    this.failurePolicy = options.failurePolicy === 'error' ? 'error' : 'isolate';
    this.fsync = options.fsync === true;
    this.prevHash = '0'.repeat(64);
    this._ready = false;
    this._closed = false;
    this._queue = [];
    this._queuedBytes = 0;
    this._pumpPromise = null;
    this._initPromise = null;
    this.stats = { appended: 0, failed: 0, rejected: 0, dropped: 0, highWaterItems: 0, highWaterBytes: 0 };
  }

  init() {
    if (!this.enabled || this._ready) return Promise.resolve(this);
    if (this._initPromise) return this._initPromise;
    this._initPromise = (async () => {
      await fsp.mkdir(this.dir, { recursive: true, mode: 0o750 });
      try {
        const state = JSON.parse(await fsp.readFile(this.stateFile, 'utf8'));
        if (typeof state.prevHash === 'string' && /^[a-f0-9]{64}$/i.test(state.prevHash)) this.prevHash = state.prevHash;
      } catch (error) {
        if (error?.code !== 'ENOENT') this.logger?.warn?.('[RNFS:Audit] state could not be loaded', { error: error?.message || String(error) });
      }
      this._ready = true;
      return this;
    })().catch((error) => { this._initPromise = null; throw error; });
    return this._initPromise;
  }

  append(event) {
    if (!this.enabled) return Promise.resolve(null);
    if (this._closed) return Promise.reject(new RNFSError('RNFS audit logger is closed', { code: 'RNFS_AUDIT_CLOSED', status: 503 }));
    const safeEvent = redact(event || {});
    const bytes = Buffer.byteLength(JSON.stringify(safeEvent));
    if (bytes > this.maxEventBytes) return Promise.reject(tooLarge('RNFS audit event exceeds the configured size limit', { bytes, maxEventBytes: this.maxEventBytes }));
    if (this._queue.length >= this.maxQueueItems || this._queuedBytes + bytes > this.maxQueueBytes) {
      if (this.overflow === 'drop') {
        this.stats.dropped++;
        return Promise.resolve(null);
      }
      if (this.overflow === 'drop-oldest') {
        while (
          this._queue.length &&
          (this._queue.length >= this.maxQueueItems || this._queuedBytes + bytes > this.maxQueueBytes)
        ) {
          const dropped = this._queue.shift();
          this._queuedBytes = Math.max(0, this._queuedBytes - dropped.bytes);
          this.stats.dropped++;
          dropped.completion.resolve(null);
        }
      }
      if (this._queue.length >= this.maxQueueItems || this._queuedBytes + bytes > this.maxQueueBytes) {
        this.stats.rejected++;
        return Promise.reject(new RNFSError('RNFS audit queue is full', {
          code: 'RNFS_AUDIT_BACKPRESSURE', status: 503, retryable: true,
          details: this.snapshot(),
        }));
      }
    }
    const completion = deferred();
    this._queue.push({ event: safeEvent, bytes, completion });
    this._queuedBytes += bytes;
    this.stats.highWaterItems = Math.max(this.stats.highWaterItems, this._queue.length);
    this.stats.highWaterBytes = Math.max(this.stats.highWaterBytes, this._queuedBytes);
    this._pump();
    return completion.promise;
  }

  async flush() {
    if (!this.enabled) return;
    await this._pump();
  }

  async close() {
    if (this._closed) return;
    await this.flush();
    this._closed = true;
  }

  snapshot() {
    return {
      enabled: this.enabled,
      ready: this._ready,
      closed: this._closed,
      queueDepth: this._queue.length,
      queuedBytes: this._queuedBytes,
      limits: { maxQueueItems: this.maxQueueItems, maxQueueBytes: this.maxQueueBytes, maxEventBytes: this.maxEventBytes },
      stats: { ...this.stats },
    };
  }

  async verify() {
    if (!this.enabled) return { ok: true, entries: 0 };
    await this.init();
    let previous = '0'.repeat(64);
    let entries = 0;
    let buffer = '';
    const stream = fs.createReadStream(this.logFile, { encoding: 'utf8' });
    try {
      for await (const chunk of stream) {
        buffer += chunk;
        if (Buffer.byteLength(buffer) > this.maxLineBytes * 2) {
          return { ok: false, entries, error: 'Audit line exceeds maximum size' };
        }
        let index;
        while ((index = buffer.indexOf('\n')) !== -1) {
          const line = buffer.slice(0, index); buffer = buffer.slice(index + 1);
          if (!line.trim()) continue;
          if (Buffer.byteLength(line) > this.maxLineBytes) return { ok: false, entries, error: 'Audit line exceeds maximum size' };
          const document = JSON.parse(line);
          const { hash, ...payload } = document;
          const expected = hashPayload(previous, payload);
          if (hash !== expected) return { ok: false, entries, expected, actual: hash };
          previous = hash; entries++;
        }
      }
    } catch (error) {
      if (error?.code === 'ENOENT') return { ok: true, entries: 0, prevHash: previous };
      throw error;
    }
    return { ok: true, entries, prevHash: previous };
  }

  _pump() {
    if (this._pumpPromise) return this._pumpPromise;
    if (!this._queue.length) return Promise.resolve();
    this._pumpPromise = (async () => {
      await this.init();
      while (this._queue.length) {
        const entry = this._queue.shift();
        this._queuedBytes = Math.max(0, this._queuedBytes - entry.bytes);
        try {
          const hash = await this._appendNow(entry.event);
          this.stats.appended++;
          entry.completion.resolve(hash);
        } catch (error) {
          this.stats.failed++;
          entry.completion.reject(error);
          this.logger?.error?.('[RNFS:Audit] append failed', { error: error?.message || String(error) });
          if (this.failurePolicy === 'error') {
            for (const pending of this._queue.splice(0)) {
              this._queuedBytes = Math.max(0, this._queuedBytes - pending.bytes);
              pending.completion.reject(error);
            }
            throw error;
          }
        }
      }
    })().finally(() => { this._pumpPromise = null; if (this._queue.length) this._pump(); });
    return this._pumpPromise;
  }

  async _appendNow(event) {
    const payload = { ts: nowIso(), ...event };
    const hash = hashPayload(this.prevHash, payload);
    const line = `${JSON.stringify({ ...payload, hash })}\n`;
    await fsp.appendFile(this.logFile, line, { encoding: 'utf8', mode: 0o640 });
    if (this.fsync) {
      const handle = await fsp.open(this.logFile, 'r');
      try { await handle.sync(); } finally { await handle.close(); }
    }
    this.prevHash = hash;
    const temporary = `${this.stateFile}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`;
    await fsp.writeFile(temporary, JSON.stringify({ prevHash: hash, updatedAt: nowIso() }), { encoding: 'utf8', mode: 0o640 });
    await fsp.rename(temporary, this.stateFile);
    return hash;
  }
}

export default AuditLogger;
```

## Change 28: `src/fs/src/fs/observability/Metrics.js`

**File**: `src/fs/src/fs/observability/Metrics.js`

**Anchor**: Locate this exact line or block:

```js
'use strict';

import { performance } from 'node:perf_hooks';

function percentile(values, p) {
  if (!values.length) return 0;
  const sorted = values.slice().sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * p) - 1));
  return sorted[idx];
}

export class Metrics {
  constructor({ historyLimit = 2048 } = {}) {
    this.historyLimit = Math.max(32, Number(historyLimit) || 2048);
    this.counters = new Map();
    this.histograms = new Map();
    this.gauges = new Map();
  }

  inc(name, by = 1, labels = null) {
    const key = this._key(name, labels);
    this.counters.set(key, (this.counters.get(key) || 0) + by);
  }

  gauge(name, value, labels = null) {
    this.gauges.set(this._key(name, labels), Number(value) || 0);
  }

  observe(name, value, labels = null) {
    const key = this._key(name, labels);
    let arr = this.histograms.get(key);
    if (!arr) this.histograms.set(key, (arr = []));
    arr.push(Number(value) || 0);
    if (arr.length > this.historyLimit) arr.splice(0, arr.length - this.historyLimit);
  }

  async time(name, fn, labels = null) {
    const start = performance.now();
    try {
      return await fn();
    } finally {
      this.observe(name, performance.now() - start, labels);
    }
  }

  snapshot() {
    const hist = {};
    for (const [key, arr] of this.histograms) {
      hist[key] = {
        count: arr.length,
        min: arr.length ? Math.min(...arr) : 0,
        max: arr.length ? Math.max(...arr) : 0,
        avg: arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0,
        p50: percentile(arr, 0.50),
        p95: percentile(arr, 0.95),
        p99: percentile(arr, 0.99),
      };
    }
    return {
      counters: Object.fromEntries(this.counters),
      gauges: Object.fromEntries(this.gauges),
      histograms: hist,
    };
  }

  prometheus({ prefix = 'rawnode_fs' } = {}) {
    const lines = [];
    for (const [key, value] of this.counters) lines.push(`${prefix}_${this._metricKey(key)} ${value}`);
    for (const [key, value] of this.gauges) lines.push(`${prefix}_${this._metricKey(key)} ${value}`);
    for (const [key, arr] of this.histograms) {
      lines.push(`${prefix}_${this._metricKey(key)}_count ${arr.length}`);
      lines.push(`${prefix}_${this._metricKey(key)}_p95 ${percentile(arr, 0.95)}`);
      lines.push(`${prefix}_${this._metricKey(key)}_p99 ${percentile(arr, 0.99)}`);
    }
    return lines.join('\n') + (lines.length ? '\n' : '');
  }

  _key(name, labels) {
    if (!labels) return String(name);
    const suffix = Object.keys(labels).sort().map((k) => `${k}=${labels[k]}`).join(',');
    return `${name}{${suffix}}`;
  }

  _metricKey(key) {
    return String(key).replace(/[^a-zA-Z0-9_]+/g, '_').replace(/^_+|_+$/g, '').toLowerCase();
  }
}
```

**Action**: Replace it with:

**Payload**:

```js
'use strict';

import { performance } from 'node:perf_hooks';

const DEFAULT_LABELS = Object.freeze(new Set(['op', 'mount', 'driver', 'code', 'state', 'result']));

function percentile(values, p) {
  if (!values.length) return 0;
  const sorted = values.slice().sort((left, right) => left - right);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * p) - 1));
  return sorted[index];
}
function metricName(value) {
  return String(value || 'metric').replace(/[^a-zA-Z0-9_:]+/g, '_').replace(/^_+|_+$/g, '').toLowerCase();
}
function labelValue(value) {
  const text = String(value ?? 'unknown').replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 128);
  return text || 'unknown';
}

export class Metrics {
  constructor(options = {}) {
    this.historyLimit = Math.max(32, Math.min(100_000, Number(options.historyLimit) || 2048));
    this.maxSeries = Math.max(16, Number(options.maxSeries || 2048));
    this.allowedLabels = new Set(options.allowedLabels || DEFAULT_LABELS);
    this.counters = new Map();
    this.histograms = new Map();
    this.gauges = new Map();
    this.series = new Set();
    this.droppedSeries = 0;
  }

  inc(name, by = 1, labels = null) {
    const key = this._key(name, labels);
    if (!key) return false;
    this.counters.set(key, (this.counters.get(key) || 0) + (Number(by) || 0));
    return true;
  }

  gauge(name, value, labels = null) {
    const key = this._key(name, labels);
    if (!key) return false;
    this.gauges.set(key, Number(value) || 0);
    return true;
  }

  observe(name, value, labels = null) {
    const key = this._key(name, labels);
    if (!key) return false;
    let values = this.histograms.get(key);
    if (!values) this.histograms.set(key, (values = []));
    values.push(Number(value) || 0);
    if (values.length > this.historyLimit) values.splice(0, values.length - this.historyLimit);
    return true;
  }

  async time(name, fn, labels = null) {
    const started = performance.now();
    try { return await fn(); }
    finally { this.observe(name, performance.now() - started, labels); }
  }

  snapshot() {
    const histograms = {};
    for (const [key, values] of this.histograms) {
      histograms[key] = {
        count: values.length,
        min: values.length ? Math.min(...values) : 0,
        max: values.length ? Math.max(...values) : 0,
        avg: values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0,
        p50: percentile(values, 0.50),
        p95: percentile(values, 0.95),
        p99: percentile(values, 0.99),
      };
    }
    return {
      counters: Object.fromEntries(this.counters),
      gauges: Object.fromEntries(this.gauges),
      histograms,
      series: this.series.size,
      maxSeries: this.maxSeries,
      droppedSeries: this.droppedSeries,
    };
  }

  prometheus({ prefix = 'rawnode_fs' } = {}) {
    const lines = [];
    const write = (key, suffix, value) => {
      const parsed = parseKey(key);
      const labels = Object.entries(parsed.labels)
        .map(([name, entry]) => `${name}="${escapeLabel(entry)}"`)
        .join(',');
      lines.push(`${metricName(prefix)}_${metricName(parsed.name)}${suffix}${labels ? `{${labels}}` : ''} ${Number(value) || 0}`);
    };
    for (const [key, value] of this.counters) write(key, '', value);
    for (const [key, value] of this.gauges) write(key, '', value);
    for (const [key, values] of this.histograms) {
      write(key, '_count', values.length);
      write(key, '_p50', percentile(values, 0.50));
      write(key, '_p95', percentile(values, 0.95));
      write(key, '_p99', percentile(values, 0.99));
    }
    lines.push(`${metricName(prefix)}_metric_series ${this.series.size}`);
    lines.push(`${metricName(prefix)}_metric_series_dropped_total ${this.droppedSeries}`);
    return `${lines.join('\n')}\n`;
  }

  reset() {
    this.counters.clear();
    this.histograms.clear();
    this.gauges.clear();
    this.series.clear();
    this.droppedSeries = 0;
  }

  _key(name, labels) {
    const normalizedName = metricName(name);
    const safeLabels = {};
    for (const key of Object.keys(labels || {}).sort()) {
      if (!this.allowedLabels.has(key)) continue;
      safeLabels[metricName(key)] = labelValue(labels[key]);
    }
    const suffix = Object.entries(safeLabels).map(([key, value]) => `${key}=${value}`).join(',');
    const series = suffix ? `${normalizedName}{${suffix}}` : normalizedName;
    if (!this.series.has(series) && this.series.size >= this.maxSeries) {
      this.droppedSeries++;
      return null;
    }
    this.series.add(series);
    return series;
  }
}

function parseKey(key) {
  const text = String(key);
  const index = text.indexOf('{');
  if (index === -1) return { name: text, labels: {} };
  const labels = {};
  for (const pair of text.slice(index + 1, -1).split(',')) {
    const equal = pair.indexOf('=');
    if (equal > 0) labels[pair.slice(0, equal)] = pair.slice(equal + 1);
  }
  return { name: text.slice(0, index), labels };
}
function escapeLabel(value) {
  return String(value).replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/"/g, '\\"');
}

export default Metrics;
```

## Change 29: `src/fs/src/fs/observability/index.js`

**File**: `src/fs/src/fs/observability/index.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';
export { Metrics } from './Metrics.js';
export { AuditLogger } from './AuditLogger.js';
```

## Change 30: `src/fs/src/fs/operation/AdmissionController.js`

**File**: `src/fs/src/fs/operation/AdmissionController.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import { performance } from 'node:perf_hooks';
import { RNFSAdmissionRejectedError, RNFSOperationAbortedError } from '../errors.js';
import { DeliveryState } from './DeliveryState.js';
import { parseBytes } from '../utils/bytes.js';

function positive(value, fallback, minimum = 1) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= minimum ? number : fallback;
}

function nonNegative(value, fallback = 0) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= 0 ? number : fallback;
}

export class AdmissionLease {
  constructor(controller, entry) {
    this.controller = controller;
    this.entry = entry;
    this.released = false;
  }

  get bytes() { return this.entry.bytes; }
  get weight() { return this.entry.weight; }
  get waitedMs() { return this.entry.waitedMs; }

  release() {
    if (this.released) return false;
    this.released = true;
    return this.controller._release(this.entry);
  }

  async [Symbol.asyncDispose]() {
    this.release();
  }
}

export class AdmissionController {
  constructor(options = {}) {
    this.maxConcurrent = positive(options.maxConcurrent, 64);
    this.maxQueue = nonNegative(options.maxQueue ?? options.maxQueued, 1024);
    this.maxInFlightBytes = parseBytes(options.maxInFlightBytes, 256 * 1024 * 1024);
    this.maxQueuedBytes = parseBytes(options.maxQueuedBytes, 512 * 1024 * 1024);
    this.defaultReservationBytes = parseBytes(options.defaultReservationBytes, 64 * 1024);
    this.inFlight = 0;
    this.inFlightBytes = 0;
    this.queuedBytes = 0;
    this.queue = [];
    this.closed = false;
    this.stats = {
      admitted: 0,
      queued: 0,
      rejected: 0,
      cancelled: 0,
      released: 0,
      highWaterConcurrent: 0,
      highWaterInFlightBytes: 0,
      highWaterQueue: 0,
      highWaterQueuedBytes: 0,
    };
  }

  acquire(operation, options = {}) {
    if (this.closed) return Promise.reject(new RNFSAdmissionRejectedError('Filesystem admission controller is closed.', {
      code: 'RNFS_ADMISSION_CLOSED',
    }));

    const weight = positive(options.weight, 1);
    const bytes = nonNegative(options.bytes, this.defaultReservationBytes);
    if (weight > this.maxConcurrent) {
      return Promise.reject(this._reject('Operation weight exceeds maxConcurrent.', operation, { weight, bytes }));
    }
    if (this.maxInFlightBytes > 0 && bytes > this.maxInFlightBytes) {
      return Promise.reject(this._reject('Operation reservation exceeds maxInFlightBytes.', operation, { weight, bytes }));
    }

    const entry = {
      operation,
      weight,
      bytes,
      enqueuedAt: performance.now(),
      waitedMs: 0,
      state: 'new',
      resolve: null,
      reject: null,
      abortListener: null,
    };

    if (this._fits(entry) && this.queue.length === 0) {
      return Promise.resolve(this._grant(entry));
    }

    if (this.queue.length >= this.maxQueue) {
      return Promise.reject(this._reject('Filesystem operation queue is full.', operation, { weight, bytes }));
    }
    if (this.maxQueuedBytes > 0 && this.queuedBytes + bytes > this.maxQueuedBytes) {
      return Promise.reject(this._reject('Filesystem queued-byte budget is exhausted.', operation, { weight, bytes }));
    }

    operation?.markDelivery?.(DeliveryState.QUEUED);
    entry.state = 'queued';
    this.stats.queued++;
    this.queuedBytes += bytes;
    this.queue.push(entry);
    this.stats.highWaterQueue = Math.max(this.stats.highWaterQueue, this.queue.length);
    this.stats.highWaterQueuedBytes = Math.max(this.stats.highWaterQueuedBytes, this.queuedBytes);

    return new Promise((resolve, reject) => {
      entry.resolve = resolve;
      entry.reject = reject;
      const signal = operation?.signal || options.signal;
      if (!signal) return;
      const onAbort = () => {
        if (entry.state !== 'queued') return;
        this._removeQueued(entry);
        entry.state = 'cancelled';
        this.stats.cancelled++;
        const reason = signal.reason instanceof Error
          ? signal.reason
          : new RNFSOperationAbortedError('Filesystem operation aborted while queued.');
        reject(reason);
        this._drain();
      };
      entry.abortListener = onAbort;
      if (signal.aborted) onAbort();
      else signal.addEventListener('abort', onAbort, { once: true });
    });
  }

  snapshot() {
    return Object.freeze({
      closed: this.closed,
      limits: Object.freeze({
        maxConcurrent: this.maxConcurrent,
        maxQueue: this.maxQueue,
        maxInFlightBytes: this.maxInFlightBytes,
        maxQueuedBytes: this.maxQueuedBytes,
        defaultReservationBytes: this.defaultReservationBytes,
      }),
      current: Object.freeze({
        inFlight: this.inFlight,
        inFlightBytes: this.inFlightBytes,
        queued: this.queue.length,
        queuedBytes: this.queuedBytes,
      }),
      stats: Object.freeze({ ...this.stats }),
    });
  }

  close(error = null) {
    if (this.closed) return;
    this.closed = true;
    const reason = error instanceof Error ? error : new RNFSAdmissionRejectedError(
      'Filesystem admission controller closed before the operation was admitted.',
      { code: 'RNFS_ADMISSION_CLOSED' },
    );
    for (const entry of this.queue.splice(0)) {
      this.queuedBytes -= entry.bytes;
      entry.state = 'rejected';
      this._detachAbort(entry);
      entry.reject?.(reason);
    }
    this.queuedBytes = 0;
  }

  _fits(entry) {
    if (this.inFlight + entry.weight > this.maxConcurrent) return false;
    if (this.maxInFlightBytes > 0 && this.inFlightBytes + entry.bytes > this.maxInFlightBytes) return false;
    return true;
  }

  _grant(entry) {
    if (entry.state === 'queued') {
      this._removeQueued(entry);
      entry.waitedMs = Math.max(0, performance.now() - entry.enqueuedAt);
    }
    entry.state = 'admitted';
    this._detachAbort(entry);
    this.inFlight += entry.weight;
    this.inFlightBytes += entry.bytes;
    this.stats.admitted++;
    this.stats.highWaterConcurrent = Math.max(this.stats.highWaterConcurrent, this.inFlight);
    this.stats.highWaterInFlightBytes = Math.max(this.stats.highWaterInFlightBytes, this.inFlightBytes);
    entry.operation?.admitted?.(entry.waitedMs);
    return new AdmissionLease(this, entry);
  }

  _release(entry) {
    if (entry.state !== 'admitted') return false;
    entry.state = 'released';
    this.inFlight = Math.max(0, this.inFlight - entry.weight);
    this.inFlightBytes = Math.max(0, this.inFlightBytes - entry.bytes);
    this.stats.released++;
    this._drain();
    return true;
  }

  _drain() {
    if (this.closed || this.queue.length === 0) return;
    let progress = true;
    while (progress && this.queue.length) {
      progress = false;
      for (let index = 0; index < this.queue.length; index++) {
        const entry = this.queue[index];
        if (entry.state !== 'queued') continue;
        if (!this._fits(entry)) continue;
        const lease = this._grant(entry);
        entry.resolve?.(lease);
        progress = true;
        break;
      }
    }
  }

  _removeQueued(entry) {
    const index = this.queue.indexOf(entry);
    if (index !== -1) {
      this.queue.splice(index, 1);
      this.queuedBytes = Math.max(0, this.queuedBytes - entry.bytes);
    }
    this._detachAbort(entry);
  }

  _detachAbort(entry) {
    if (!entry.abortListener) return;
    entry.operation?.signal?.removeEventListener?.('abort', entry.abortListener);
    entry.abortListener = null;
  }

  _reject(message, operation, details) {
    this.stats.rejected++;
    return new RNFSAdmissionRejectedError(message, {
      operation,
      retryAfterMs: 25,
      details: {
        ...details,
        admission: this.snapshot(),
      },
    });
  }
}

export default AdmissionController;
```

## Change 31: `src/fs/src/fs/operation/Deadline.js`

**File**: `src/fs/src/fs/operation/Deadline.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import { RNFSDeadlineExceededError, RNFSOperationAbortedError } from '../errors.js';

function abortReason(signal, fallback = 'Filesystem operation aborted') {
  if (signal?.reason instanceof Error) return signal.reason;
  return new RNFSOperationAbortedError(fallback, {
    details: signal?.reason == null ? null : { reason: String(signal.reason) },
  });
}

export class OperationDeadline {
  constructor(options = {}) {
    this.startedAt = Number(options.startedAt || Date.now());
    const requestedDeadline = options.deadlineAt == null ? null : Number(options.deadlineAt);
    const requestedTimeout = options.timeoutMs == null ? null : Number(options.timeoutMs);
    this.deadlineAt = Number.isFinite(requestedDeadline)
      ? Math.max(this.startedAt, requestedDeadline)
      : Number.isFinite(requestedTimeout) && requestedTimeout > 0
        ? this.startedAt + requestedTimeout
        : null;
    this.controller = new AbortController();
    this.signal = this.controller.signal;
    this._listeners = [];
    this._timer = null;
    this._disposed = false;

    for (const signal of [options.signal, ...(options.signals || [])].filter(Boolean)) {
      this.link(signal);
    }

    if (this.deadlineAt != null && !this.signal.aborted) {
      const remaining = this.deadlineAt - Date.now();
      if (remaining <= 0) this.controller.abort(this._deadlineError());
      else {
        this._timer = setTimeout(() => this.controller.abort(this._deadlineError()), remaining);
      }
    }
  }

  static from(options = {}) {
    if (options instanceof OperationDeadline) return options;
    return new OperationDeadline(options);
  }

  link(signal) {
    if (!signal || signal === this.signal || this._disposed) return this;
    if (signal.aborted) {
      if (!this.signal.aborted) this.controller.abort(abortReason(signal));
      return this;
    }
    const onAbort = () => {
      if (!this.signal.aborted) this.controller.abort(abortReason(signal));
    };
    signal.addEventListener('abort', onAbort, { once: true });
    this._listeners.push([signal, onAbort]);
    return this;
  }

  remainingMs() {
    return this.deadlineAt == null ? Number.POSITIVE_INFINITY : Math.max(0, this.deadlineAt - Date.now());
  }

  throwIfAborted(phase = null) {
    if (!this.signal.aborted) return;
    const reason = this.signal.reason;
    if (reason instanceof Error) throw reason;
    throw new RNFSOperationAbortedError('Filesystem operation aborted', {
      details: phase ? { phase } : null,
    });
  }

  phaseOptions(phase, options = {}) {
    return {
      ...options,
      phase,
      signal: this.signal,
      timeoutMs: Number.isFinite(this.remainingMs()) ? this.remainingMs() : options.timeoutMs,
      deadlineAt: this.deadlineAt,
    };
  }

  abort(reason = null) {
    if (!this.signal.aborted) {
      this.controller.abort(reason instanceof Error ? reason : new RNFSOperationAbortedError(
        reason ? String(reason) : 'Filesystem operation aborted',
      ));
    }
  }

  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    if (this._timer) clearTimeout(this._timer);
    this._timer = null;
    for (const [signal, listener] of this._listeners.splice(0)) {
      signal.removeEventListener('abort', listener);
    }
  }

  _deadlineError() {
    return new RNFSDeadlineExceededError('Filesystem operation deadline exceeded', {
      details: {
        startedAt: new Date(this.startedAt).toISOString(),
        deadlineAt: this.deadlineAt == null ? null : new Date(this.deadlineAt).toISOString(),
      },
    });
  }
}

export async function abortableSleep(ms, options = {}) {
  const duration = Math.max(0, Number(ms) || 0);
  const deadline = options.deadline instanceof OperationDeadline
    ? options.deadline
    : new OperationDeadline({ signal: options.signal, timeoutMs: options.timeoutMs });
  let timer;
  try {
    deadline.throwIfAborted(options.phase || 'sleep');
    await new Promise((resolve, reject) => {
      const onAbort = () => reject(abortReason(deadline.signal));
      deadline.signal.addEventListener('abort', onAbort, { once: true });
      timer = setTimeout(() => {
        deadline.signal.removeEventListener('abort', onAbort);
        resolve();
      }, duration);
    });
  } finally {
    if (timer) clearTimeout(timer);
    if (!(options.deadline instanceof OperationDeadline)) deadline.dispose();
  }
}

export default OperationDeadline;
```

## Change 32: `src/fs/src/fs/operation/DeliveryState.js`

**File**: `src/fs/src/fs/operation/DeliveryState.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

export const DeliveryState = Object.freeze({
  NOT_ADMITTED: 'notAdmitted',
  QUEUED: 'queued',
  ADMITTED: 'admitted',
  EXECUTING: 'executing',
  WRITTEN: 'written',
  POSSIBLY_EXECUTED: 'possiblyExecuted',
  SERVER_REJECTED: 'serverRejected',
  ACKNOWLEDGED: 'acknowledged',
  OUTCOME_UNKNOWN: 'outcomeUnknown',
  CANCELLED: 'cancelled',
});

const RANK = Object.freeze({
  [DeliveryState.NOT_ADMITTED]: 0,
  [DeliveryState.QUEUED]: 1,
  [DeliveryState.ADMITTED]: 2,
  [DeliveryState.EXECUTING]: 3,
  [DeliveryState.WRITTEN]: 4,
  [DeliveryState.POSSIBLY_EXECUTED]: 5,
  [DeliveryState.SERVER_REJECTED]: 6,
  [DeliveryState.ACKNOWLEDGED]: 7,
  [DeliveryState.OUTCOME_UNKNOWN]: 8,
  [DeliveryState.CANCELLED]: 9,
});

export function deliveryRank(state) {
  return RANK[state] ?? -1;
}

export function deliveryWasAttempted(value) {
  const state = typeof value === 'string' ? value : value?.delivery;
  return deliveryRank(state) >= deliveryRank(DeliveryState.WRITTEN)
    && state !== DeliveryState.CANCELLED;
}

export function deliveryMayHaveCommitted(value) {
  const state = typeof value === 'string' ? value : value?.delivery;
  return [
    DeliveryState.POSSIBLY_EXECUTED,
    DeliveryState.ACKNOWLEDGED,
    DeliveryState.OUTCOME_UNKNOWN,
  ].includes(state);
}

export function monotonicDelivery(current, next) {
  if (!next || !(next in RANK)) return current || DeliveryState.NOT_ADMITTED;
  if (!current || !(current in RANK)) return next;
  if (next === DeliveryState.OUTCOME_UNKNOWN || next === DeliveryState.CANCELLED) return next;
  return deliveryRank(next) >= deliveryRank(current) ? next : current;
}

export function withDelivery(error, delivery, details = null) {
  if (!error || typeof error !== 'object') return error;
  error.delivery = delivery;
  if (details && typeof details === 'object') {
    error.details = { ...(error.details || {}), ...details, delivery };
  }
  return error;
}
```

## Change 33: `src/fs/src/fs/operation/OperationContext.js`

**File**: `src/fs/src/fs/operation/OperationContext.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import { randomUUID } from 'node:crypto';
import { OperationDeadline } from './Deadline.js';
import { DeliveryState, monotonicDelivery } from './DeliveryState.js';

export const RNFS_OPERATION_CONTEXT = Symbol.for('rawnode.fs.operationContext');

function cleanId(value, fallback = null) {
  const text = value == null ? '' : String(value).trim();
  return text || fallback;
}

function actorId(input = {}) {
  const auth = input.authContext || input.auth || {};
  return cleanId(input.principalId || input.actorId || auth.userId || auth.id || auth.sub, null);
}

export class OperationContext {
  constructor(input = {}, defaults = {}) {
    const parent = input.parent instanceof OperationContext ? input.parent : defaults.parent || null;
    this.operationId = cleanId(input.operationId || input.id, randomUUID());
    this.parentOperationId = cleanId(input.parentOperationId, parent?.operationId || null);
    this.rootOperationId = cleanId(input.rootOperationId, parent?.rootOperationId || parent?.operationId || this.operationId);
    this.correlationId = cleanId(input.correlationId || input.requestId, parent?.correlationId || this.operationId);
    this.requestId = cleanId(input.requestId, parent?.requestId || null);
    this.operation = cleanId(input.operation || input.name || defaults.operation, 'unknown');
    this.subject = input.subject ?? defaults.subject ?? null;
    this.mount = cleanId(input.mount || defaults.mount, null);
    this.tenantId = cleanId(input.tenantId || input.tenant || input.authContext?.tenantId, parent?.tenantId || null);
    this.principalId = actorId(input) || parent?.principalId || null;
    this.idempotencyKey = cleanId(input.idempotencyKey, parent?.idempotencyKey || null);
    this.attempt = Math.max(1, Number(input.attempt || defaults.attempt || 1));
    this.internal = input.internal === true || defaults.internal === true;
    this.mutation = input.mutation === true || defaults.mutation === true;
    this.createdAt = Number(input.createdAt || Date.now());
    this.startedAt = null;
    this.completedAt = null;
    this.queueDurationMs = 0;
    this.durationMs = 0;
    this.delivery = DeliveryState.NOT_ADMITTED;
    this.outcome = 'pending';
    this.error = null;
    this.bytesReserved = Math.max(0, Number(input.bytesReserved || defaults.bytesReserved || 0));
    this.bytesTransferred = 0;
    this.metadata = Object.freeze({ ...(parent?.metadata || {}), ...(defaults.metadata || {}), ...(input.metadata || {}) });
    this.deadline = input.deadline instanceof OperationDeadline
      ? input.deadline
      : new OperationDeadline({
          startedAt: this.createdAt,
          deadlineAt: input.deadlineAt ?? defaults.deadlineAt ?? parent?.deadline?.deadlineAt,
          timeoutMs: input.timeoutMs ?? defaults.timeoutMs,
          signals: [input.signal, defaults.signal, parent?.signal].filter(Boolean),
        });
    this.signal = this.deadline.signal;
    this._ownsDeadline = !(input.deadline instanceof OperationDeadline) && !parent;
    this._parent = parent;
    this._lease = null;
    this._closed = false;
  }

  child(input = {}) {
    return new OperationContext({
      ...input,
      parent: this,
      signal: input.signal,
      deadline: this.deadline,
      rootOperationId: this.rootOperationId,
      correlationId: input.correlationId || this.correlationId,
      tenantId: input.tenantId || this.tenantId,
      principalId: input.principalId || this.principalId,
      idempotencyKey: input.idempotencyKey || this.idempotencyKey,
      internal: input.internal !== false,
    });
  }

  markDelivery(state) {
    this.delivery = monotonicDelivery(this.delivery, state);
    return this.delivery;
  }

  admitted(waitedMs = 0) {
    this.queueDurationMs = Math.max(0, Number(waitedMs) || 0);
    this.markDelivery(this.queueDurationMs > 0 ? DeliveryState.QUEUED : DeliveryState.ADMITTED);
    this.startedAt ||= Date.now();
    this.markDelivery(DeliveryState.ADMITTED);
    return this;
  }

  executing() {
    this.startedAt ||= Date.now();
    this.markDelivery(DeliveryState.EXECUTING);
    return this;
  }

  addBytes(bytes) {
    const value = Number(bytes) || 0;
    if (value > 0) this.bytesTransferred += value;
    return this.bytesTransferred;
  }

  succeed() {
    this.markDelivery(DeliveryState.ACKNOWLEDGED);
    this.outcome = 'success';
    this.completedAt = Date.now();
    this.durationMs = Math.max(0, this.completedAt - (this.startedAt || this.createdAt));
    return this;
  }

  fail(error) {
    if (this.signal.aborted && this.delivery !== DeliveryState.OUTCOME_UNKNOWN) {
      this.markDelivery(DeliveryState.CANCELLED);
    }
    this.outcome = 'error';
    this.error = error || null;
    this.completedAt = Date.now();
    this.durationMs = Math.max(0, this.completedAt - (this.startedAt || this.createdAt));
    return this;
  }

  toJSON(options = {}) {
    return {
      schemaVersion: 1,
      operationId: this.operationId,
      parentOperationId: this.parentOperationId,
      rootOperationId: this.rootOperationId,
      correlationId: this.correlationId,
      requestId: this.requestId,
      operation: this.operation,
      subject: options.includeSubject === true ? this.subject : undefined,
      mount: this.mount,
      tenantId: this.tenantId,
      principalId: this.principalId,
      attempt: this.attempt,
      internal: this.internal,
      mutation: this.mutation,
      delivery: this.delivery,
      outcome: this.outcome,
      queueDurationMs: this.queueDurationMs,
      durationMs: this.durationMs,
      bytesReserved: this.bytesReserved,
      bytesTransferred: this.bytesTransferred,
      createdAt: new Date(this.createdAt).toISOString(),
      startedAt: this.startedAt ? new Date(this.startedAt).toISOString() : null,
      completedAt: this.completedAt ? new Date(this.completedAt).toISOString() : null,
      deadlineAt: this.deadline.deadlineAt ? new Date(this.deadline.deadlineAt).toISOString() : null,
      metadata: this.metadata,
    };
  }

  close() {
    if (this._closed) return;
    this._closed = true;
    if (this._ownsDeadline) this.deadline.dispose();
  }
}

export function getOperationContext(value) {
  if (value instanceof OperationContext) return value;
  return value?.[RNFS_OPERATION_CONTEXT] instanceof OperationContext
    ? value[RNFS_OPERATION_CONTEXT]
    : value?.operationContext instanceof OperationContext
      ? value.operationContext
      : null;
}

export function withOperationContext(base = {}, operation) {
  const context = base && typeof base === 'object' ? Object.create(base) : {};
  Object.defineProperty(context, RNFS_OPERATION_CONTEXT, {
    configurable: false,
    enumerable: false,
    writable: false,
    value: operation,
  });
  Object.defineProperty(context, 'operationContext', {
    configurable: false,
    enumerable: false,
    writable: false,
    value: operation,
  });
  return context;
}

export default OperationContext;
```

## Change 34: `src/fs/src/fs/operation/OperationExecutor.js`

**File**: `src/fs/src/fs/operation/OperationExecutor.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import { performance } from 'node:perf_hooks';
import { AdmissionController } from './AdmissionController.js';
import { OperationContext, getOperationContext, withOperationContext } from './OperationContext.js';
import {
  DeliveryState,
  deliveryMayHaveCommitted,
  deliveryWasAttempted,
} from './DeliveryState.js';
import {
  RNFSOperationAbortedError,
  normalizeError,
  serializeRNFSError,
} from '../errors.js';

function isReadable(value) {
  return value && typeof value.on === 'function' && typeof value.pipe === 'function';
}

function boundedSubject(value) {
  const text = value == null ? '' : String(value);
  const query = text.indexOf('?');
  const withoutQuery = query === -1 ? text : `${text.slice(0, query)}?[redacted]`;
  return withoutQuery.length > 1024 ? `${withoutQuery.slice(0, 1024)}…` : withoutQuery;
}

function operationLabels(operation) {
  return {
    op: operation.operation,
    mount: operation.mount || 'none',
  };
}

export class OperationExecutor {
  constructor(options = {}) {
    this.metrics = options.metrics || null;
    this.emit = typeof options.emit === 'function' ? options.emit : null;
    this.logger = options.logger || null;
    this.defaultTimeoutMs = Math.max(0, Number(options.defaultTimeoutMs || options.deadlineMs || 0));
    this.observabilityStrict = options.observabilityStrict === true;
    this.historyLimit = Math.max(0, Math.min(10_000, Number(options.historyLimit ?? 256) || 0));
    this.history = [];
    this.active = new Map();
    this.admission = options.admission instanceof AdmissionController
      ? options.admission
      : new AdmissionController(options.admission || options);
    this.closed = false;
  }

  async execute(spec = {}) {
    if (this.closed) throw new RNFSOperationAbortedError('Filesystem execution engine is closed.', {
      code: 'RNFS_EXECUTOR_CLOSED',
    });

    const parent = getOperationContext(spec.context);
    const operation = parent
      ? parent.child({
          operation: spec.name,
          subject: spec.subject,
          mount: spec.mount,
          mutation: spec.mutation,
          timeoutMs: spec.options?.timeoutMs,
          signal: spec.options?.signal,
          correlationId: spec.options?.correlationId,
          requestId: spec.options?.requestId,
          tenantId: spec.options?.tenantId,
          principalId: spec.options?.principalId,
          authContext: spec.options?.authContext,
          idempotencyKey: spec.options?.idempotencyKey,
          metadata: spec.metadata,
        })
      : new OperationContext({
          ...(spec.context && typeof spec.context === 'object' ? spec.context : {}),
          operation: spec.name,
          subject: spec.subject,
          mount: spec.mount,
          mutation: spec.mutation,
          timeoutMs: spec.options?.timeoutMs ?? this.defaultTimeoutMs,
          deadlineAt: spec.options?.deadlineAt,
          signal: spec.options?.signal,
          correlationId: spec.options?.correlationId,
          requestId: spec.options?.requestId,
          tenantId: spec.options?.tenantId,
          principalId: spec.options?.principalId,
          authContext: spec.options?.authContext,
          idempotencyKey: spec.options?.idempotencyKey,
          bytesReserved: spec.bytes,
          metadata: spec.metadata,
        });
    const internalContext = withOperationContext(spec.context || {}, operation);
    const root = !parent;
    let lease = null;
    const started = performance.now();

    try {
      operation.deadline.throwIfAborted('admission');
      if (root) {
        lease = await this.admission.acquire(operation, {
          weight: spec.weight || 1,
          bytes: spec.bytes,
        });
        operation._lease = lease;
      } else {
        operation.admitted(0);
      }
      operation.executing();
      this.active.set(operation.operationId, operation);
      this.metrics?.inc?.('operations_total', 1, operationLabels(operation));
      this.metrics?.gauge?.('operations_active', this.active.size);
      await this._event('fs:operation:start', this._eventPayload(operation));

      const result = await spec.run({
        operation,
        context: internalContext,
        signal: operation.signal,
        deadline: operation.deadline,
      });

      if (spec.streamResult === true && isReadable(result)) {
        return this._trackStream(result, operation, lease, started);
      }

      await this._finishSuccess(operation, lease, started);
      return result;
    } catch (error) {
      throw await this._finishError(operation, lease, started, error);
    }
  }

  snapshot(options = {}) {
    return Object.freeze({
      closed: this.closed,
      active: Object.freeze([...this.active.values()].map((operation) => operation.toJSON({
        includeSubject: options.includeSubjects === true,
      }))),
      admission: this.admission.snapshot(),
      history: Object.freeze(this.history.map((entry) => Object.freeze({ ...entry }))),
    });
  }

  async close(options = {}) {
    if (this.closed) return this.snapshot();
    this.closed = true;
    this.admission.close();
    if (options.abortActive === true) {
      for (const operation of this.active.values()) operation.deadline.abort('Filesystem execution engine is closing.');
    }
    return this.snapshot();
  }

  _trackStream(stream, operation, lease, started) {
    let settled = false;
    const onAbort = () => {
      const reason = operation.signal.reason instanceof Error
        ? operation.signal.reason
        : new RNFSOperationAbortedError('Filesystem stream aborted.');
      if (!stream.destroyed) stream.destroy(reason);
    };

    const cleanup = () => {
      operation.signal.removeEventListener('abort', onAbort);
      stream.removeListener('end', onEnd);
      stream.removeListener('error', onError);
      stream.removeListener('close', onClose);
    };
    const success = () => {
      if (settled) return;
      settled = true;
      cleanup();
      void this._finishSuccess(operation, lease, started).catch((error) => {
        this.logger?.warn?.('[RNFS] Post-success observability failed', {
          operationId: operation.operationId,
          error: error?.message || String(error),
        });
      });
    };
    const failure = (error) => {
      if (settled) return;
      settled = true;
      cleanup();
      void this._finishError(operation, lease, started, error).catch(() => {});
    };
    const onEnd = () => success();
    const onError = (error) => failure(error);
    const onClose = () => {
      if (stream.readableEnded || stream.complete === true) success();
      else failure(new RNFSOperationAbortedError('Filesystem read stream closed before completion.', {
        code: 'RNFS_STREAM_CLOSED_EARLY',
        operation,
      }));
    };

    operation.signal.addEventListener('abort', onAbort, { once: true });
    stream.once('end', onEnd);
    stream.once('error', onError);
    stream.once('close', onClose);

    Object.defineProperty(stream, 'rnfsOperation', {
      configurable: true,
      enumerable: false,
      writable: false,
      value: operation,
    });

    if (operation.signal.aborted) queueMicrotask(onAbort);
    else if (stream.readableEnded) queueMicrotask(success);
    return stream;
  }

  async _finishSuccess(operation, lease, started) {
    if (operation.outcome !== 'pending') return;
    operation.succeed();
    this.metrics?.inc?.('operations_ok_total', 1, operationLabels(operation));
    this.metrics?.observe?.('operation_duration_ms', performance.now() - started, operationLabels(operation));
    this.metrics?.observe?.('operation_queue_ms', operation.queueDurationMs, operationLabels(operation));
    if (operation.bytesTransferred > 0) this.metrics?.inc?.('bytes_transferred_total', operation.bytesTransferred, operationLabels(operation));
    this._release(operation, lease);
    this._remember(operation, null);
    await this._event('fs:operation:success', this._eventPayload(operation));
  }

  async _finishError(operation, lease, started, error) {
    if (operation.outcome === 'success') {
      return normalizeError(error, {
        operation,
        committed: true,
        delivery: operation.delivery || DeliveryState.ACKNOWLEDGED,
      });
    }
    if (operation.outcome === 'error') return normalizeError(error, { operation });
    if (operation.mutation && deliveryWasAttempted(operation) && operation.delivery !== DeliveryState.SERVER_REJECTED) {
      operation.markDelivery(DeliveryState.OUTCOME_UNKNOWN);
    }
    operation.fail(error);
    const normalized = normalizeError(error, {
      code: `RNFS_${String(operation.operation || 'operation').replace(/[^a-z0-9]+/gi, '_').toUpperCase()}_FAILED`,
      operation,
      delivery: operation.delivery,
      committed: deliveryMayHaveCommitted(operation),
    });
    normalized.withOperation?.(operation, {
      delivery: operation.delivery,
      committed: deliveryMayHaveCommitted(operation),
    });
    this.metrics?.inc?.('operations_error_total', 1, {
      ...operationLabels(operation),
      code: normalized.code || 'RNFS_ERROR',
    });
    this.metrics?.observe?.('operation_duration_ms', performance.now() - started, operationLabels(operation));
    this._release(operation, lease);
    this._remember(operation, normalized);
    await this._event('fs:operation:error', {
      ...this._eventPayload(operation),
      error: serializeRNFSError(normalized),
    });
    return normalized;
  }

  _release(operation, lease) {
    this.active.delete(operation.operationId);
    this.metrics?.gauge?.('operations_active', this.active.size);
    lease?.release?.();
    operation.close();
  }

  _remember(operation, error) {
    if (!this.historyLimit) return;
    this.history.push(Object.freeze({
      ...operation.toJSON({ includeSubject: false }),
      error: error ? serializeRNFSError(error) : null,
    }));
    if (this.history.length > this.historyLimit) {
      this.history.splice(0, this.history.length - this.historyLimit);
    }
  }

  _eventPayload(operation) {
    return {
      schemaVersion: 1,
      ...operation.toJSON({ includeSubject: false }),
      subject: boundedSubject(operation.subject),
    };
  }

  async _event(name, payload) {
    if (!this.emit) return;
    try {
      await this.emit(name, payload);
    } catch (error) {
      this.logger?.warn?.('[RNFS] Observability event failed', {
        event: name,
        error: error?.message || String(error),
      });
      if (this.observabilityStrict) throw error;
    }
  }
}

export default OperationExecutor;
```

## Change 35: `src/fs/src/fs/operation/index.js`

**File**: `src/fs/src/fs/operation/index.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

export * from './DeliveryState.js';
export * from './Deadline.js';
export * from './OperationContext.js';
export * from './AdmissionController.js';
export * from './OperationExecutor.js';
```

## Change 36: `src/fs/src/fs/security/Encryption.js`

**File**: `src/fs/src/fs/security/Encryption.js`

**Anchor**: Locate this exact line or block:

```js
'use strict';

import crypto from 'node:crypto';
import { badRequest } from '../errors.js';

export function normalizeKey(key) {
  if (!key) throw badRequest('Encryption key is required');
  const buf = Buffer.isBuffer(key) ? key : Buffer.from(String(key), /^[a-f0-9]{64}$/i.test(String(key)) ? 'hex' : 'base64');
  if (buf.length !== 32) throw badRequest('AES-256-GCM key must be exactly 32 bytes');
  return buf;
}

export function createEncryptTransform({ key, aad = undefined, iv = undefined } = {}) {
  const k = normalizeKey(key);
  const nonce = iv ? Buffer.from(iv, typeof iv === 'string' ? 'hex' : undefined) : crypto.randomBytes(12);
  if (nonce.length !== 12) throw badRequest('AES-256-GCM IV must be 12 bytes');
  const cipher = crypto.createCipheriv('aes-256-gcm', k, nonce, { authTagLength: 16 });
  if (aad) cipher.setAAD(Buffer.isBuffer(aad) ? aad : Buffer.from(String(aad)));
  return {
    stream: cipher,
    iv: nonce,
    getTag: () => cipher.getAuthTag(),
  };
}

export function createDecryptTransform({ key, iv, tag, aad = undefined } = {}) {
  const k = normalizeKey(key);
  const nonce = Buffer.isBuffer(iv) ? iv : Buffer.from(String(iv || ''), 'hex');
  const authTag = Buffer.isBuffer(tag) ? tag : Buffer.from(String(tag || ''), 'hex');
  if (nonce.length !== 12) throw badRequest('AES-256-GCM IV must be 12 bytes');
  if (authTag.length !== 16) throw badRequest('AES-256-GCM tag must be 16 bytes');
  const decipher = crypto.createDecipheriv('aes-256-gcm', k, nonce, { authTagLength: 16 });
  if (aad) decipher.setAAD(Buffer.isBuffer(aad) ? aad : Buffer.from(String(aad)));
  decipher.setAuthTag(authTag);
  return decipher;
}

export async function resolveEncryptionKey(keyResolver, meta = {}) {
  if (!keyResolver) return null;
  if (typeof keyResolver === 'function') return keyResolver(meta);
  if (keyResolver && typeof keyResolver.resolve === 'function') return keyResolver.resolve(meta);
  if (keyResolver.key) return keyResolver;
  return null;
}
```

**Action**: Replace it with:

**Payload**:

```js
'use strict';

import crypto from 'node:crypto';
import { badRequest } from '../errors.js';

export function normalizeKey(key) {
  if (!key) throw badRequest('Encryption key is required');
  const buf = Buffer.isBuffer(key) ? key : Buffer.from(String(key), /^[a-f0-9]{64}$/i.test(String(key)) ? 'hex' : 'base64');
  if (buf.length !== 32) throw badRequest('AES-256-GCM key must be exactly 32 bytes');
  return buf;
}

export function createEncryptTransform({ key, aad = undefined, iv = undefined } = {}) {
  const k = normalizeKey(key);
  const nonce = iv ? Buffer.from(iv, typeof iv === 'string' ? 'hex' : undefined) : crypto.randomBytes(12);
  if (nonce.length !== 12) throw badRequest('AES-256-GCM IV must be 12 bytes');
  const cipher = crypto.createCipheriv('aes-256-gcm', k, nonce, { authTagLength: 16 });
  if (aad) cipher.setAAD(Buffer.isBuffer(aad) ? aad : Buffer.from(String(aad)));
  return {
    stream: cipher,
    iv: nonce,
    getTag: () => cipher.getAuthTag(),
  };
}

export function createDecryptTransform({ key, iv, tag, aad = undefined } = {}) {
  const k = normalizeKey(key);
  const nonce = Buffer.isBuffer(iv) ? iv : Buffer.from(String(iv || ''), 'hex');
  const authTag = Buffer.isBuffer(tag) ? tag : Buffer.from(String(tag || ''), 'hex');
  if (nonce.length !== 12) throw badRequest('AES-256-GCM IV must be 12 bytes');
  if (authTag.length !== 16) throw badRequest('AES-256-GCM tag must be 16 bytes');
  const decipher = crypto.createDecipheriv('aes-256-gcm', k, nonce, { authTagLength: 16 });
  if (aad) decipher.setAAD(Buffer.isBuffer(aad) ? aad : Buffer.from(String(aad)));
  decipher.setAuthTag(authTag);
  return decipher;
}

export async function resolveEncryptionKey(keyResolver, meta = {}) {
  if (!keyResolver) return null;
  if (typeof keyResolver === 'function') return keyResolver(meta);
  if (keyResolver && typeof keyResolver.resolve === 'function') return keyResolver.resolve(meta);
  if (keyResolver.key) return keyResolver;
  return null;
}
```

## Change 37: `src/fs/src/fs/security/NetworkPolicy.js`

**File**: `src/fs/src/fs/security/NetworkPolicy.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import dns from 'node:dns/promises';
import net from 'node:net';
import { RNFSSecurityError, badRequest } from '../errors.js';

const DEFAULT_DENIED_HOSTS = Object.freeze([
  'localhost',
  'localhost.localdomain',
  'metadata.google.internal',
  'metadata',
]);

function normalizeHost(value) {
  return String(value || '').trim().replace(/^\[|\]$/g, '').toLowerCase();
}

function hostMatches(pattern, host) {
  const expected = normalizeHost(pattern);
  const actual = normalizeHost(host);
  if (!expected) return false;
  if (expected === actual) return true;
  if (expected.startsWith('*.')) {
    const suffix = expected.slice(1);
    return actual.endsWith(suffix) && actual.length > suffix.length;
  }
  return false;
}

function ipv4Number(address) {
  const parts = String(address).split('.').map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return null;
  return (((parts[0] * 256 + parts[1]) * 256 + parts[2]) * 256 + parts[3]) >>> 0;
}

function ipv4In(address, base, prefix) {
  const value = ipv4Number(address);
  const start = ipv4Number(base);
  if (value == null || start == null) return false;
  const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
  return (value & mask) === (start & mask);
}

function isPrivateIpv4(address) {
  return [
    ['0.0.0.0', 8],
    ['10.0.0.0', 8],
    ['100.64.0.0', 10],
    ['127.0.0.0', 8],
    ['169.254.0.0', 16],
    ['172.16.0.0', 12],
    ['192.0.0.0', 24],
    ['192.0.2.0', 24],
    ['192.88.99.0', 24],
    ['192.168.0.0', 16],
    ['198.18.0.0', 15],
    ['198.51.100.0', 24],
    ['203.0.113.0', 24],
    ['224.0.0.0', 4],
    ['240.0.0.0', 4],
  ].some(([base, prefix]) => ipv4In(address, base, prefix));
}

function normalizedIpv6(address) {
  return normalizeHost(address).split('%')[0];
}

function mappedIpv4(address) {
  const value = normalizedIpv6(address);
  const match = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(value);
  return match ? match[1] : null;
}

function isPrivateIpv6(address) {
  const value = normalizedIpv6(address);
  const mapped = mappedIpv4(value);
  if (mapped) return isPrivateIpv4(mapped);
  return value === '::' || value === '::1'
    || /^f[cd][0-9a-f]{2}:/i.test(value)
    || /^fe[89ab][0-9a-f]:/i.test(value)
    || /^2001:db8:/i.test(value)
    || /^ff/i.test(value);
}

export function isPrivateNetworkAddress(address) {
  const family = net.isIP(normalizeHost(address));
  if (family === 4) return isPrivateIpv4(address);
  if (family === 6) return isPrivateIpv6(address);
  return false;
}

export class NetworkPolicy {
  constructor(options = {}) {
    this.mode = String(options.mode || 'compat').toLowerCase();
    const allowHttp = options.allowHttp === undefined ? this.mode === 'compat' : options.allowHttp === true;
    this.allowedProtocols = new Set((options.allowedProtocols || (allowHttp ? ['http:', 'https:'] : ['https:']))
      .map((protocol) => String(protocol).toLowerCase().replace(/:$/, '') + ':'));
    this.allowPrivateNetworks = options.allowPrivateNetworks === undefined
      ? this.mode === 'compat'
      : options.allowPrivateNetworks === true;
    this.allowUrlCredentials = options.allowUrlCredentials === true;
    this.allowedHosts = (options.allowedHosts || []).map(normalizeHost).filter(Boolean);
    const defaultDenied = this.mode === 'compat' ? [] : DEFAULT_DENIED_HOSTS;
    this.deniedHosts = [...defaultDenied, ...(options.deniedHosts || [])].map(normalizeHost).filter(Boolean);
    this.lookup = typeof options.lookup === 'function' ? options.lookup : dns.lookup.bind(dns);
    this.maxAddresses = Math.max(1, Math.min(64, Number(options.maxAddresses) || 16));
  }

  async authorize(input) {
    let url;
    try { url = input instanceof URL ? new URL(input.href) : new URL(String(input)); }
    catch (error) { throw badRequest('Invalid remote storage URL.', { cause: error }); }

    if (!this.allowedProtocols.has(url.protocol.toLowerCase())) {
      throw new RNFSSecurityError(`Remote protocol '${url.protocol}' is not allowed.`, {
        code: 'RNFS_NETWORK_PROTOCOL_DENIED',
        details: { protocol: url.protocol },
      });
    }
    if ((url.username || url.password) && !this.allowUrlCredentials) {
      throw new RNFSSecurityError('Credentials embedded in remote storage URLs are not allowed.', {
        code: 'RNFS_NETWORK_URL_CREDENTIALS_DENIED',
      });
    }

    const host = normalizeHost(url.hostname);
    if (!host) throw badRequest('Remote storage URL requires a hostname.');
    if (this.allowedHosts.length && !this.allowedHosts.some((pattern) => hostMatches(pattern, host))) {
      throw new RNFSSecurityError(`Remote host '${host}' is not in the allowlist.`, {
        code: 'RNFS_NETWORK_HOST_NOT_ALLOWED',
        details: { host },
      });
    }
    if (this.deniedHosts.some((pattern) => hostMatches(pattern, host)) && !this.allowedHosts.some((pattern) => hostMatches(pattern, host))) {
      throw new RNFSSecurityError(`Remote host '${host}' is denied.`, {
        code: 'RNFS_NETWORK_HOST_DENIED',
        details: { host },
      });
    }

    const literalFamily = net.isIP(host);
    const addresses = literalFamily
      ? [{ address: host, family: literalFamily }]
      : await this.lookup(host, { all: true, verbatim: true });
    const normalized = (Array.isArray(addresses) ? addresses : [addresses])
      .filter((entry) => entry?.address)
      .slice(0, this.maxAddresses)
      .map((entry) => ({ address: normalizeHost(entry.address), family: Number(entry.family) || net.isIP(entry.address) }));
    if (!normalized.length) {
      throw new RNFSSecurityError(`Remote host '${host}' did not resolve to an address.`, {
        code: 'RNFS_NETWORK_DNS_EMPTY',
        retryable: true,
        details: { host },
      });
    }
    if (!this.allowPrivateNetworks) {
      const denied = normalized.find((entry) => isPrivateNetworkAddress(entry.address));
      if (denied) {
        throw new RNFSSecurityError(`Remote host '${host}' resolved to a private or reserved address.`, {
          code: 'RNFS_NETWORK_PRIVATE_ADDRESS_DENIED',
          details: { host, address: denied.address, family: denied.family },
        });
      }
    }

    const selected = normalized[0];
    return Object.freeze({
      url,
      host,
      address: selected.address,
      family: selected.family,
      addresses: Object.freeze(normalized),
      lookup: (_hostname, _options, callback) => callback(null, selected.address, selected.family),
    });
  }

  snapshot() {
    return Object.freeze({
      mode: this.mode,
      allowedProtocols: Object.freeze([...this.allowedProtocols]),
      allowPrivateNetworks: this.allowPrivateNetworks,
      allowUrlCredentials: this.allowUrlCredentials,
      allowedHosts: Object.freeze([...this.allowedHosts]),
      deniedHosts: Object.freeze([...this.deniedHosts]),
      maxAddresses: this.maxAddresses,
    });
  }
}

export default NetworkPolicy;
```

## Change 38: `src/fs/src/fs/security/PolicyEngine.js`

**File**: `src/fs/src/fs/security/PolicyEngine.js`

**Anchor**: Locate this exact line or block:

```js
'use strict';

import { forbidden } from '../errors.js';

function asArray(v) { return v == null ? [] : (Array.isArray(v) ? v : [v]); }
function matchOne(pattern, value) {
  if (pattern === '*') return true;
  const p = String(pattern ?? '');
  const v = String(value ?? '');
  if (p === v) return true;
  if (!p.includes('*')) return false;
  const re = new RegExp('^' + p.split('*').map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$');
  return re.test(v);
}
function anyMatch(patterns, value) { return asArray(patterns).some((p) => matchOne(p, value)); }

export class PolicyEngine {
  constructor(policies = {}) {
    this.policies = policies || {};
    this.roles = this.policies.roles || {};
    this.rules = asArray(this.policies.rules);
    this.defaultEffect = this.policies.defaultEffect || this.policies.default || 'allow';
  }

  async authorize(input) {
    const result = await this.check(input);
    if (!result.allow) throw forbidden(`Access denied: ${result.reason}`, { input, result });
    return result;
  }

  async check({ action, resource, authContext = {}, attrs = {}, metadata = null }) {
    const ctx = { action, resource, auth: authContext || {}, attrs: attrs || {}, metadata };

    if (metadata?.acl && !this._aclAllows(metadata.acl, ctx)) {
      return { allow: false, reason: 'object-acl' };
    }

    for (const role of asArray(authContext.role || authContext.roles)) {
      const rolePolicy = this.roles[role];
      if (!rolePolicy) continue;
      const denied = await this._matchesStatements(rolePolicy.deny, ctx);
      if (denied) return { allow: false, reason: `role:${role}:deny` };
      const allowed = await this._matchesStatements(rolePolicy.allow, ctx);
      if (allowed) return { allow: true, reason: `role:${role}:allow` };
    }

    for (const rule of this.rules) {
      if (!await this._matchesRule(rule, ctx)) continue;
      const effect = String(rule.effect || 'allow').toLowerCase();
      if (effect === 'deny') return { allow: false, reason: rule.reason || 'rule-deny' };
      if (effect === 'allow') return { allow: true, reason: rule.reason || 'rule-allow' };
    }

    return { allow: this.defaultEffect !== 'deny', reason: `default:${this.defaultEffect}` };
  }

  async _matchesStatements(statements, ctx) {
    for (const st of asArray(statements)) {
      if (await this._matchesRule(st, ctx)) return true;
    }
    return false;
  }

  async _matchesRule(rule, ctx) {
    if (!rule) return false;
    if (typeof rule === 'function') return !!(await rule(ctx));
    if (rule.actions && !anyMatch(rule.actions, ctx.action)) return false;
    if (rule.action && !anyMatch(rule.action, ctx.action)) return false;
    if (rule.resources && !anyMatch(rule.resources, ctx.resource)) return false;
    if (rule.resource && !anyMatch(rule.resource, ctx.resource)) return false;
    if (rule.roles) {
      const roles = asArray(ctx.auth.role || ctx.auth.roles);
      if (!roles.some((r) => asArray(rule.roles).includes(r))) return false;
    }
    if (typeof rule.when === 'function') return !!(await rule.when(ctx));
    if (rule.when && typeof rule.when === 'object') {
      for (const [k, expected] of Object.entries(rule.when)) {
        const actual = k.split('.').reduce((o, part) => o == null ? undefined : o[part], ctx);
        if (actual !== expected) return false;
      }
    }
    return true;
  }

  _aclAllows(acl, ctx) {
    const userId = ctx.auth.userId || ctx.auth.id || ctx.auth.sub;
    if (!acl || acl.public === true) return true;
    if (acl.ownerId && userId && acl.ownerId === userId) return true;
    const grants = asArray(acl.grants);
    for (const grant of grants) {
      if (grant.userId && grant.userId !== userId) continue;
      if (grant.actions && !anyMatch(grant.actions, ctx.action)) continue;
      return true;
    }
    return false;
  }
}
```

**Action**: Replace it with:

**Payload**:

```js
'use strict';

import { forbidden } from '../errors.js';

function asArray(v) { return v == null ? [] : (Array.isArray(v) ? v : [v]); }
function matchOne(pattern, value) {
  if (pattern === '*') return true;
  const p = String(pattern ?? '');
  const v = String(value ?? '');
  if (p === v) return true;
  if (!p.includes('*')) return false;
  const re = new RegExp('^' + p.split('*').map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$');
  return re.test(v);
}
function anyMatch(patterns, value) { return asArray(patterns).some((p) => matchOne(p, value)); }

export class PolicyEngine {
  constructor(policies = {}) {
    this.policies = policies || {};
    this.roles = this.policies.roles || {};
    this.rules = asArray(this.policies.rules);
    this.defaultEffect = this.policies.defaultEffect || this.policies.default || 'allow';
  }

  async authorize(input) {
    const result = await this.check(input);
    if (!result.allow) throw forbidden(`Access denied: ${result.reason}`, { input, result });
    return result;
  }

  async check({ action, resource, authContext = {}, attrs = {}, metadata = null }) {
    const ctx = { action, resource, auth: authContext || {}, attrs: attrs || {}, metadata };

    if (metadata?.acl && !this._aclAllows(metadata.acl, ctx)) {
      return { allow: false, reason: 'object-acl' };
    }

    for (const role of asArray(authContext.role || authContext.roles)) {
      const rolePolicy = this.roles[role];
      if (!rolePolicy) continue;
      const denied = await this._matchesStatements(rolePolicy.deny, ctx);
      if (denied) return { allow: false, reason: `role:${role}:deny` };
      const allowed = await this._matchesStatements(rolePolicy.allow, ctx);
      if (allowed) return { allow: true, reason: `role:${role}:allow` };
    }

    for (const rule of this.rules) {
      if (!await this._matchesRule(rule, ctx)) continue;
      const effect = String(rule.effect || 'allow').toLowerCase();
      if (effect === 'deny') return { allow: false, reason: rule.reason || 'rule-deny' };
      if (effect === 'allow') return { allow: true, reason: rule.reason || 'rule-allow' };
    }

    return { allow: this.defaultEffect !== 'deny', reason: `default:${this.defaultEffect}` };
  }

  async _matchesStatements(statements, ctx) {
    for (const st of asArray(statements)) {
      if (await this._matchesRule(st, ctx)) return true;
    }
    return false;
  }

  async _matchesRule(rule, ctx) {
    if (!rule) return false;
    if (typeof rule === 'function') return !!(await rule(ctx));
    if (rule.actions && !anyMatch(rule.actions, ctx.action)) return false;
    if (rule.action && !anyMatch(rule.action, ctx.action)) return false;
    if (rule.resources && !anyMatch(rule.resources, ctx.resource)) return false;
    if (rule.resource && !anyMatch(rule.resource, ctx.resource)) return false;
    if (rule.roles) {
      const roles = asArray(ctx.auth.role || ctx.auth.roles);
      if (!roles.some((r) => asArray(rule.roles).includes(r))) return false;
    }
    if (typeof rule.when === 'function') return !!(await rule.when(ctx));
    if (rule.when && typeof rule.when === 'object') {
      for (const [k, expected] of Object.entries(rule.when)) {
        const actual = k.split('.').reduce((o, part) => o == null ? undefined : o[part], ctx);
        if (actual !== expected) return false;
      }
    }
    return true;
  }

  _aclAllows(acl, ctx) {
    const userId = ctx.auth.userId || ctx.auth.id || ctx.auth.sub;
    if (!acl || acl.public === true) return true;
    if (acl.ownerId && userId && acl.ownerId === userId) return true;
    const grants = asArray(acl.grants);
    for (const grant of grants) {
      if (grant.userId && grant.userId !== userId) continue;
      if (grant.actions && !anyMatch(grant.actions, ctx.action)) continue;
      return true;
    }
    return false;
  }
}
```

## Change 39: `src/fs/src/fs/security/index.js`

**File**: `src/fs/src/fs/security/index.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';
export { PolicyEngine } from './PolicyEngine.js';
export { NetworkPolicy, isPrivateNetworkAddress } from './NetworkPolicy.js';
export * from './Encryption.js';
```

## Change 40: `src/fs/src/fs/testing/index.js`

**File**: `src/fs/src/fs/testing/index.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import { Readable } from 'node:stream';
import { createRNFS } from '../RNFS.js';
import { BaseDriver } from '../drivers/BaseDriver.js';
import { readStreamBuffer } from '../utils/stream.js';
import { RNFSError } from '../errors.js';

export function createTestRNFS(options = {}) {
  return createRNFS({
    ...options,
    compatibility: { profile: 'strict', ...(options.compatibility || {}) },
    audit: { enabled: false, ...(options.audit || {}) },
    metrics: { enabled: true, historyLimit: 128, maxSeries: 256, ...(options.metrics || {}) },
    execution: {
      maxConcurrent: 8,
      maxQueued: 32,
      maxInFlightBytes: 16 * 1024 * 1024,
      maxQueuedBytes: 32 * 1024 * 1024,
      defaultTimeoutMs: 5_000,
      ...(options.execution || {}),
    },
    metadata: { driver: 'memory', maxRecords: 10_000, ...(options.metadata || {}) },
    mounts: {
      memory: { driver: 'memory', maxBytes: 8 * 1024 * 1024, maxTotalBytes: 64 * 1024 * 1024 },
      ...(options.mounts || {}),
    },
  });
}

export async function collectStream(stream, options = {}) {
  const maxBytes = Number(options.maxBytes);
  if (!Number.isFinite(maxBytes) || maxBytes <= 0) {
    throw new TypeError('collectStream requires an explicit positive maxBytes limit.');
  }
  return readStreamBuffer(stream, { maxBytes, signal: options.signal });
}

export function readableFrom(value) {
  if (value && typeof value.pipe === 'function') return value;
  return Readable.from([value == null ? '' : value]);
}

/**
 * Deterministic test wrapper that can fail, delay, or mutate selected driver
 * calls without changing the wrapped driver's public contract.
 */
export class FaultInjectionDriver extends BaseDriver {
  constructor(driver, plan = {}) {
    if (!driver) throw new TypeError('FaultInjectionDriver requires a driver.');
    super({
      name: `fault:${driver.name || driver.constructor?.name || 'driver'}`,
      capabilities: driver.capabilities || [],
      capabilityDetails: driver.capabilityDetails || {},
      readOnly: driver.readOnly === true,
    });
    this.driver = driver;
    this.plan = normalizePlan(plan);
    this.calls = new Map();
    this.readOnly = driver.readOnly === true;
  }

  count(operation) { return this.calls.get(String(operation)) || 0; }
  reset() { this.calls.clear(); return this; }

  async boot(options) { return this.driver.boot?.(options); }
  async init(options) { return this.driver.init?.(options); }
  async close(options) { return this.driver.close?.(options); }
  async healthCheck(options) { return this.driver.healthCheck?.(options) || { ok: true }; }

  async _invoke(operation, args) {
    const count = this.count(operation) + 1;
    this.calls.set(operation, count);
    const rule = this.plan[operation] || this.plan['*'] || null;
    if (rule?.delayMs > 0) await delay(rule.delayMs, args?.signal);
    if (shouldFail(rule, count, 'before')) throw injectedError(operation, count, rule);
    const method = this.driver?.[operation];
    if (typeof method !== 'function') throw new RNFSError(`Wrapped driver does not implement ${operation}().`, {
      code: 'RNFS_CAPABILITY_UNSUPPORTED',
      status: 501,
    });
    const result = await method.call(this.driver, args);
    if (shouldFail(rule, count, 'after')) throw injectedError(operation, count, rule, { committed: true });
    return typeof rule?.transform === 'function' ? rule.transform(result, { operation, count, args }) : result;
  }
}

for (const operation of [
  'read', 'write', 'append', 'copy', 'move', 'remove', 'mkdir', 'exists', 'stat', 'list', 'presign',
  'createMultipart', 'uploadPart', 'completeMultipart', 'abortMultipart',
]) {
  Object.defineProperty(FaultInjectionDriver.prototype, operation, {
    configurable: false,
    enumerable: false,
    writable: false,
    value: function invoke(args = {}) { return this._invoke(operation, args); },
  });
}

function normalizePlan(plan) {
  const output = {};
  for (const [operation, value] of Object.entries(plan || {})) {
    output[operation] = typeof value === 'number' ? { failAt: [value] } : { ...(value || {}) };
  }
  return Object.freeze(output);
}

function shouldFail(rule, count, phase) {
  if (!rule || String(rule.phase || 'before') !== phase) return false;
  if (rule.always === true) return true;
  if (Array.isArray(rule.failAt)) return rule.failAt.map(Number).includes(count);
  if (rule.failAt != null) return Number(rule.failAt) === count;
  if (rule.afterCalls != null) return count > Number(rule.afterCalls);
  return false;
}

function injectedError(operation, count, rule, details = {}) {
  return new RNFSError(rule.message || `Injected ${operation} failure at call ${count}.`, {
    code: rule.code || 'RNFS_FAULT_INJECTED',
    status: Number(rule.status) || 503,
    retryable: rule.retryable === true,
    committed: details.committed === true,
    details: { operation, count, phase: rule.phase || 'before', ...(rule.details || {}) },
  });
}

function delay(ms, signal) {
  return new Promise((resolve, reject) => {
    let timer;
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal.reason instanceof Error ? signal.reason : Object.assign(new Error('Fault delay aborted.'), { name: 'AbortError', code: 'ABORT_ERR' }));
    };
    if (signal?.aborted) return onAbort();
    signal?.addEventListener('abort', onAbort, { once: true });
    timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, Math.max(0, Number(ms) || 0));
  });
}
```

## Change 41: `src/fs/src/fs/uri.js`

**File**: `src/fs/src/fs/uri.js`

**Anchor**: Locate this exact line or block:

```js
'use strict';

import { normalizeVfsPath } from './utils/path.js';
import { badRequest } from './errors.js';

export function parseURI(uri) {
  if (typeof uri !== 'string' || !uri.trim()) throw badRequest('Filesystem URI must be a non-empty string');
  const raw = String(uri);
  const afterScheme = raw.replace(/^[a-z][a-z0-9+.-]*:\/\/[^/]+/i, '');
  const decodedPathish = decodeURIComponent(afterScheme.split('?')[0] || '');
  if (/(^|\/)\.\.(?:\/|$)/.test(decodedPathish.replace(/\\/g, '/'))) {
    throw badRequest('Path traversal detected in filesystem URI');
  }
  let u;
  try {
    u = new URL(uri);
  } catch (err) {
    throw badRequest(`Invalid filesystem URI '${uri}'`, { cause: err });
  }
  const scheme = u.protocol.replace(/:$/, '').toLowerCase();
  const mount = decodeURIComponent(u.hostname || '');
  if (!scheme) throw badRequest(`Invalid filesystem URI '${uri}': missing scheme`);
  if (!mount) throw badRequest(`Invalid filesystem URI '${uri}': missing mount`);
  const pathname = decodeURIComponent(u.pathname || '/');
  return {
    scheme,
    mount,
    path: normalizeVfsPath(pathname),
    raw: uri,
    query: u.searchParams,
  };
}

export function buildURI({ scheme, mount, path = '/' }) {
  return `${scheme}://${mount}${normalizeVfsPath(path)}`;
}

export function uriResource(parsed) {
  return `${parsed.scheme}://${parsed.mount}${parsed.path}`;
}
```

**Action**: Replace it with:

**Payload**:

```js
'use strict';

import { normalizeVfsPath } from './utils/path.js';
import { badRequest } from './errors.js';

const SCHEME = /^[a-z][a-z0-9+.-]*$/;
const MOUNT = /^[a-zA-Z0-9._-]+$/;
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/;

export function parseURI(uri, options = {}) {
  if (typeof uri !== 'string' || !uri.trim()) throw badRequest('Filesystem URI must be a non-empty string');
  const raw = String(uri);
  if (raw !== raw.trim()) throw badRequest('Filesystem URI must not contain surrounding whitespace');
  if (CONTROL.test(raw)) throw badRequest('Filesystem URI contains control characters');
  const maxUriBytes = Math.max(64, Number(options.maxUriBytes || 8192));
  if (Buffer.byteLength(raw) > maxUriBytes) throw badRequest(`Filesystem URI exceeds ${maxUriBytes} bytes`);
  detectEncodedTraversal(raw);

  let url;
  try { url = new URL(raw); }
  catch (error) { throw badRequest(`Invalid filesystem URI '${safeUri(raw)}'`, { cause: error }); }

  const scheme = url.protocol.replace(/:$/, '').toLowerCase();
  const mount = decodeComponent(url.hostname || '', 'mount');
  if (!SCHEME.test(scheme)) throw badRequest(`Invalid filesystem URI '${safeUri(raw)}': invalid scheme`);
  if (!mount) throw badRequest(`Invalid filesystem URI '${safeUri(raw)}': missing mount`);
  if (!MOUNT.test(mount) || Buffer.byteLength(mount) > 128) throw badRequest(`Invalid filesystem URI '${safeUri(raw)}': invalid mount`);
  const pathname = decodeComponent(url.pathname || '/', 'path');
  return {
    scheme,
    mount,
    path: normalizeVfsPath(pathname, options),
    raw,
    query: url.searchParams,
  };
}

export function buildURI({ scheme, mount, path = '/' }) {
  const normalizedScheme = String(scheme || '').toLowerCase();
  const normalizedMount = String(mount || '');
  if (!SCHEME.test(normalizedScheme)) throw badRequest('Invalid filesystem URI scheme');
  if (!MOUNT.test(normalizedMount)) throw badRequest('Invalid filesystem URI mount');
  return `${normalizedScheme}://${normalizedMount}${normalizeVfsPath(path)}`;
}

export function uriResource(parsed) { return `${parsed.scheme}://${parsed.mount}${parsed.path}`; }

function detectEncodedTraversal(raw) {
  const withoutQuery = raw.split(/[?#]/, 1)[0];
  let candidate = withoutQuery.replace(/^[a-z][a-z0-9+.-]*:\/\/[^/]+/i, '');
  for (let pass = 0; pass < 4; pass++) {
    candidate = candidate.replace(/\\/g, '/');
    if (/(^|\/)\.\.(?:\/|$)/.test(candidate)) throw badRequest('Path traversal detected in filesystem URI');
    let decoded;
    try { decoded = decodeURIComponent(candidate); }
    catch (error) { throw badRequest('Invalid percent encoding in filesystem URI', { cause: error }); }
    if (decoded === candidate) return;
    candidate = decoded;
  }
  if (/%(?:25)?2e/i.test(candidate)) throw badRequest('Ambiguous encoded path rejected in filesystem URI');
}

function decodeComponent(value, label) {
  try { return decodeURIComponent(value); }
  catch (error) { throw badRequest(`Invalid percent encoding in filesystem URI ${label}`, { cause: error }); }
}
function safeUri(value) {
  const text = String(value);
  const query = text.indexOf('?');
  return query === -1 ? text.slice(0, 512) : `${text.slice(0, query).slice(0, 512)}?[redacted]`;
}
```

## Change 42: `src/fs/src/fs/utils/bytes.js`

**File**: `src/fs/src/fs/utils/bytes.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

const SCALE = Object.freeze({
  b: 1,
  kb: 1000,
  mb: 1000 ** 2,
  gb: 1000 ** 3,
  tb: 1000 ** 4,
  kib: 1024,
  mib: 1024 ** 2,
  gib: 1024 ** 3,
  tib: 1024 ** 4,
});

export function parseBytes(value, fallback = 0, options = {}) {
  if (value == null || value === '') return fallback;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return fallback;
    return clamp(Math.trunc(value), options);
  }
  const match = /^\s*(\d+(?:\.\d+)?)\s*([kmgt]?i?b)?\s*$/i.exec(String(value));
  if (!match) return fallback;
  const amount = Number(match[1]);
  const multiplier = SCALE[String(match[2] || 'b').toLowerCase()] || 1;
  const bytes = amount * multiplier;
  return Number.isSafeInteger(Math.trunc(bytes)) ? clamp(Math.trunc(bytes), options) : fallback;
}

function clamp(value, options) {
  const minimum = Number.isSafeInteger(options.minimum) ? options.minimum : 0;
  const maximum = Number.isSafeInteger(options.maximum) ? options.maximum : Number.MAX_SAFE_INTEGER;
  return Math.min(maximum, Math.max(minimum, value));
}

export function formatBytes(value) {
  const bytes = parseBytes(value, 0);
  if (bytes < 1024) return `${bytes} B`;
  for (const [unit, scale] of [['TiB', 1024 ** 4], ['GiB', 1024 ** 3], ['MiB', 1024 ** 2], ['KiB', 1024]]) {
    if (bytes >= scale) return `${(bytes / scale).toFixed(bytes % scale === 0 ? 0 : 2)} ${unit}`;
  }
  return `${bytes} B`;
}
```

## Change 43: `src/fs/src/fs/utils/crypto.js`

**File**: `src/fs/src/fs/utils/crypto.js`

**Anchor**: Locate this exact line or block:

```js
'use strict';

import crypto from 'node:crypto';

export function randomId(bytes = 16) {
  return crypto.randomBytes(bytes).toString('hex');
}

export function sha256Hex(input) {
  return crypto.createHash('sha256').update(input).digest('hex');
}

export function hmac(key, data, enc = undefined) {
  return crypto.createHmac('sha256', key).update(data).digest(enc);
}

export function hmacBuffer(key, data) {
  return crypto.createHmac('sha256', key).update(data).digest();
}

export function timingSafeStringEqual(a, b) {
  const aa = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  if (aa.length !== bb.length) return false;
  return crypto.timingSafeEqual(aa, bb);
}

export function base64(value) {
  return Buffer.isBuffer(value) ? value.toString('base64') : Buffer.from(String(value)).toString('base64');
}

export function base64Url(value) {
  return base64(value).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function md5Base64(input) {
  return crypto.createHash('md5').update(input).digest('base64');
}
```

**Action**: Replace it with:

**Payload**:

```js
'use strict';

import crypto from 'node:crypto';

export function randomId(bytes = 16) {
  return crypto.randomBytes(bytes).toString('hex');
}

export function sha256Hex(input) {
  return crypto.createHash('sha256').update(input).digest('hex');
}

export function hmac(key, data, enc = undefined) {
  return crypto.createHmac('sha256', key).update(data).digest(enc);
}

export function hmacBuffer(key, data) {
  return crypto.createHmac('sha256', key).update(data).digest();
}

export function timingSafeStringEqual(a, b) {
  const aa = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  if (aa.length !== bb.length) return false;
  return crypto.timingSafeEqual(aa, bb);
}

export function base64(value) {
  return Buffer.isBuffer(value) ? value.toString('base64') : Buffer.from(String(value)).toString('base64');
}

export function base64Url(value) {
  return base64(value).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function md5Base64(input) {
  return crypto.createHash('md5').update(input).digest('base64');
}
```

## Change 44: `src/fs/src/fs/utils/path.js`

**File**: `src/fs/src/fs/utils/path.js`

**Anchor**: Locate this exact line or block:

```js
'use strict';

import path from 'node:path';
import { badRequest } from '../errors.js';

const WIN_RESERVED = new Set([
  'CON', 'PRN', 'AUX', 'NUL',
  'COM1', 'COM2', 'COM3', 'COM4', 'COM5', 'COM6', 'COM7', 'COM8', 'COM9',
  'LPT1', 'LPT2', 'LPT3', 'LPT4', 'LPT5', 'LPT6', 'LPT7', 'LPT8', 'LPT9',
]);

export function assertNoNullByte(value, label = 'path') {
  if (String(value ?? '').includes('\0')) {
    throw badRequest(`Invalid ${label}: null bytes are not allowed`);
  }
}

export function normalizeVfsPath(input = '/') {
  assertNoNullByte(input, 'path');
  let p = String(input || '/').replace(/\\/g, '/').trim();
  if (!p) p = '/';
  if (!p.startsWith('/')) p = '/' + p;
  p = path.posix.normalize(p);
  if (!p.startsWith('/')) p = '/' + p;
  const parts = p.split('/').filter(Boolean);
  for (const part of parts) {
    if (part === '..' || part === '.') continue;
    if (WIN_RESERVED.has(part.toUpperCase())) {
      throw badRequest(`Invalid path segment '${part}'`);
    }
    if (/[:*?"<>|]/.test(part) && process.platform === 'win32') {
      throw badRequest(`Invalid path segment '${part}'`);
    }
  }
  return p;
}

export function normalizeObjectKey(input = '') {
  assertNoNullByte(input, 'object key');
  let key = String(input ?? '').replace(/\\/g, '/');
  key = key.replace(/^\/+/, '');
  key = path.posix.normalize('/' + key).slice(1);
  if (key === '.') key = '';
  if (key.startsWith('../') || key === '..' || key.includes('/../')) {
    throw badRequest('Object key traversal is not allowed');
  }
  return key;
}

export function safeJoin(root, unsafePath = '/') {
  assertNoNullByte(root, 'root');
  const resolvedRoot = path.resolve(String(root));
  const vfsPath = normalizeVfsPath(unsafePath);
  const finalPath = path.resolve(resolvedRoot, '.' + vfsPath);
  const rel = path.relative(resolvedRoot, finalPath);
  if (rel === '') return finalPath;
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    throw badRequest('Path traversal detected');
  }
  return finalPath;
}

export function basenameFromUriPath(uriPath = '/') {
  const p = normalizeVfsPath(uriPath);
  return path.posix.basename(p);
}

export function dirnameFromUriPath(uriPath = '/') {
  const p = normalizeVfsPath(uriPath);
  return path.posix.dirname(p);
}

export function joinUriPath(...parts) {
  return normalizeVfsPath(path.posix.join(...parts.map((p) => String(p ?? ''))));
}
```

**Action**: Replace it with:

**Payload**:

```js
'use strict';

import path from 'node:path';
import { badRequest } from '../errors.js';

const WIN_RESERVED = new Set([
  'CON', 'PRN', 'AUX', 'NUL',
  'COM1', 'COM2', 'COM3', 'COM4', 'COM5', 'COM6', 'COM7', 'COM8', 'COM9',
  'LPT1', 'LPT2', 'LPT3', 'LPT4', 'LPT5', 'LPT6', 'LPT7', 'LPT8', 'LPT9',
]);
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/;
const ALTERNATE_SEPARATOR = /[\u2215\u2044\uff0f\u29f8]/;

export function assertNoNullByte(value, label = 'path') {
  if (String(value ?? '').includes('\0')) throw badRequest(`Invalid ${label}: null bytes are not allowed`);
}

export function normalizeVfsPath(input = '/', options = {}) {
  assertNoNullByte(input, 'path');
  let value = String(input || '/');
  validatePortablePath(value, options);
  value = value.normalize(options.unicodeNormalization || 'NFC').replace(/\\/g, '/').trim();
  if (!value) value = '/';
  if (!value.startsWith('/')) value = `/${value}`;
  assertNoTraversal(value, 'path');
  value = path.posix.normalize(value);
  if (!value.startsWith('/')) value = `/${value}`;
  validateSegments(value.split('/').filter(Boolean), options);
  return value;
}

export function normalizeObjectKey(input = '', options = {}) {
  assertNoNullByte(input, 'object key');
  let key = String(input ?? '');
  validatePortablePath(key, options);
  key = key.normalize(options.unicodeNormalization || 'NFC').replace(/\\/g, '/').replace(/^\/+/, '');
  assertNoTraversal(`/${key}`, 'object key');
  key = path.posix.normalize(`/${key}`).slice(1);
  if (key === '.') key = '';
  validateSegments(key.split('/').filter(Boolean), options);
  return key;
}

export function safeJoin(root, unsafePath = '/', options = {}) {
  assertNoNullByte(root, 'root');
  const resolvedRoot = path.resolve(String(root));
  const vfsPath = normalizeVfsPath(unsafePath, options);
  const finalPath = path.resolve(resolvedRoot, `.${vfsPath}`);
  const relative = path.relative(resolvedRoot, finalPath);
  if (relative === '') return finalPath;
  if (relative.startsWith('..') || path.isAbsolute(relative)) throw badRequest('Path traversal detected');
  return finalPath;
}

export function basenameFromUriPath(uriPath = '/') { return path.posix.basename(normalizeVfsPath(uriPath)); }
export function dirnameFromUriPath(uriPath = '/') { return path.posix.dirname(normalizeVfsPath(uriPath)); }
export function joinUriPath(...parts) { return normalizeVfsPath(path.posix.join(...parts.map((part) => String(part ?? '')))); }

function assertNoTraversal(value, label) {
  const segments = String(value).split('/');
  if (segments.some((segment) => segment === '..')) throw badRequest(`Path traversal detected in ${label}`);
}

function validatePortablePath(value, options) {
  if (CONTROL.test(value)) throw badRequest('Invalid path: control characters are not allowed');
  if (ALTERNATE_SEPARATOR.test(value)) throw badRequest('Invalid path: alternate Unicode separators are not allowed');
  const bytes = Buffer.byteLength(value);
  const maximum = Math.max(1, Number(options.maxPathBytes || 4096));
  if (bytes > maximum) throw badRequest(`Invalid path: maximum length is ${maximum} bytes`, { bytes, maximum });
}

function validateSegments(parts, options) {
  const maxDepth = Math.max(1, Number(options.maxDepth || 256));
  if (parts.length > maxDepth) throw badRequest(`Invalid path: maximum depth is ${maxDepth}`);
  const maxSegmentBytes = Math.max(1, Number(options.maxSegmentBytes || 255));
  for (const part of parts) {
    const bytes = Buffer.byteLength(part);
    if (bytes > maxSegmentBytes) throw badRequest(`Invalid path segment: maximum length is ${maxSegmentBytes} bytes`);
    const stem = part.replace(/[. ]+$/g, '').split('.')[0].toUpperCase();
    if (WIN_RESERVED.has(stem)) throw badRequest(`Invalid path segment '${part}'`);
    if (/[. ]$/.test(part)) throw badRequest(`Invalid path segment '${part}': trailing dot/space is not portable`);
    if (/[:*?"<>|]/.test(part)) throw badRequest(`Invalid path segment '${part}'`);
  }
}
```

## Change 45: `src/fs/src/fs/utils/range.js`

**File**: `src/fs/src/fs/utils/range.js`

**Anchor**: Locate this exact line or block:

```js
'use strict';

import { badRequest } from '../errors.js';

export function parseRangeHeader(range, size = undefined) {
  if (!range) return null;
  const m = /^bytes=(\d*)-(\d*)$/i.exec(String(range).trim());
  if (!m) throw badRequest(`Invalid range header '${range}'`);

  let start = m[1] === '' ? undefined : Number(m[1]);
  let end = m[2] === '' ? undefined : Number(m[2]);

  if (start !== undefined && (!Number.isSafeInteger(start) || start < 0)) {
    throw badRequest(`Invalid range start '${m[1]}'`);
  }
  if (end !== undefined && (!Number.isSafeInteger(end) || end < 0)) {
    throw badRequest(`Invalid range end '${m[2]}'`);
  }

  if (start === undefined && end === undefined) throw badRequest(`Invalid range header '${range}'`);

  if (size !== undefined && Number.isFinite(Number(size))) {
    const total = Number(size);
    if (start === undefined) {
      const suffix = end;
      start = Math.max(0, total - suffix);
      end = total - 1;
    } else if (end === undefined) {
      end = total - 1;
    }
    if (start > end || start >= total) {
      return { unsatisfiable: true, start, end, size: total };
    }
    end = Math.min(end, total - 1);
  }

  if (start !== undefined && end !== undefined && start > end) {
    throw badRequest(`Invalid range header '${range}'`);
  }

  return { start, end, size: size === undefined ? undefined : Number(size) };
}

export function rangeToHeader(range) {
  if (!range) return undefined;
  const start = range.start === undefined ? '' : String(range.start);
  const end = range.end === undefined ? '' : String(range.end);
  return `bytes=${start}-${end}`;
}
```

**Action**: Replace it with:

**Payload**:

```js
'use strict';

import { badRequest } from '../errors.js';

export function parseRangeHeader(range, size = undefined) {
  if (!range) return null;
  let start;
  let end;
  let source = range;
  if (range && typeof range === 'object' && !Array.isArray(range)) {
    start = range.start == null ? undefined : Number(range.start);
    end = range.end == null ? undefined : Number(range.end);
    source = rangeToHeader({ start, end });
  } else {
    const match = /^bytes=(\d*)-(\d*)$/i.exec(String(range).trim());
    if (!match) throw badRequest(`Invalid range header '${source}'`);
    start = match[1] === '' ? undefined : Number(match[1]);
    end = match[2] === '' ? undefined : Number(match[2]);
  }

  if (start !== undefined && (!Number.isSafeInteger(start) || start < 0)) {
    throw badRequest(`Invalid range start '${start}'`);
  }
  if (end !== undefined && (!Number.isSafeInteger(end) || end < 0)) {
    throw badRequest(`Invalid range end '${end}'`);
  }

  if (start === undefined && end === undefined) throw badRequest(`Invalid range header '${source}'`);

  if (size !== undefined && Number.isFinite(Number(size))) {
    const total = Number(size);
    if (start === undefined) {
      const suffix = end;
      start = Math.max(0, total - suffix);
      end = total - 1;
    } else if (end === undefined) {
      end = total - 1;
    }
    if (start > end || start >= total) {
      return { unsatisfiable: true, start, end, size: total };
    }
    end = Math.min(end, total - 1);
  }

  if (start !== undefined && end !== undefined && start > end) {
    throw badRequest(`Invalid range header '${source}'`);
  }

  return { start, end, size: size === undefined ? undefined : Number(size) };
}

export function rangeToHeader(range) {
  if (!range) return undefined;
  const start = range.start === undefined ? '' : String(range.start);
  const end = range.end === undefined ? '' : String(range.end);
  return `bytes=${start}-${end}`;
}
```

## Change 46: `src/fs/src/fs/utils/stream.js`

**File**: `src/fs/src/fs/utils/stream.js`

**Anchor**: Locate this exact line or block:

```js
'use strict';

import { Readable, Transform, PassThrough } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import crypto from 'node:crypto';
import { tooLarge, badRequest } from '../errors.js';

export function isReadableStream(value) {
  return value && typeof value.pipe === 'function' && typeof value.on === 'function';
}

export function toReadable(value) {
  if (isReadableStream(value)) return value;
  if (value === undefined || value === null) return Readable.from([]);
  if (Buffer.isBuffer(value) || value instanceof Uint8Array || typeof value === 'string') {
    return Readable.from([value]);
  }
  if (value && typeof value[Symbol.asyncIterator] === 'function') return Readable.from(value);
  throw badRequest('Expected a readable stream, Buffer, string, Uint8Array, or async iterable');
}

export class HashingTransform extends Transform {
  constructor(algorithm = 'sha256') {
    super();
    this.algorithm = algorithm;
    this.hash = crypto.createHash(algorithm);
    this.bytes = 0;
    this._digest = null;
  }

  _transform(chunk, enc, cb) {
    try {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, enc);
      this.bytes += buf.length;
      this.hash.update(buf);
      cb(null, chunk);
    } catch (err) {
      cb(err);
    }
  }

  _flush(cb) {
    try {
      this._digest = this.hash.digest('hex');
      cb();
    } catch (err) {
      cb(err);
    }
  }

  digest() {
    return this._digest;
  }
}

export class ByteLimitTransform extends Transform {
  constructor(maxBytes = 0) {
    super();
    this.maxBytes = Number(maxBytes) > 0 ? Number(maxBytes) : 0;
    this.bytes = 0;
  }

  _transform(chunk, enc, cb) {
    const len = Buffer.isBuffer(chunk) ? chunk.length : Buffer.byteLength(chunk, enc);
    this.bytes += len;
    if (this.maxBytes > 0 && this.bytes > this.maxBytes) {
      cb(tooLarge(`Payload exceeded maxBytes=${this.maxBytes}`, { maxBytes: this.maxBytes }));
      return;
    }
    cb(null, chunk);
  }
}

export async function drainStream(stream, maxBytes = 64 * 1024) {
  if (!stream || typeof stream.on !== 'function') return Buffer.alloc(0);
  const chunks = [];
  let total = 0;
  for await (const chunk of stream) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    if (total < maxBytes) {
      const remaining = maxBytes - total;
      chunks.push(buf.length > remaining ? buf.subarray(0, remaining) : buf);
    }
    total += buf.length;
  }
  return Buffer.concat(chunks);
}

export function makePassThrough() {
  return new PassThrough();
}

export { pipeline };
```

**Action**: Replace it with:

**Payload**:

```js
'use strict';

import { Readable, Transform, PassThrough } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import crypto from 'node:crypto';
import { tooLarge, badRequest, aborted } from '../errors.js';
import { DeliveryState } from '../operation/DeliveryState.js';

export function isReadableStream(value) {
  return value && typeof value.pipe === 'function' && typeof value.on === 'function';
}

export function toReadable(value) {
  if (isReadableStream(value)) return value;
  if (value === undefined || value === null) return Readable.from([]);
  if (Buffer.isBuffer(value) || value instanceof Uint8Array || typeof value === 'string') {
    return Readable.from([value]);
  }
  if (value && typeof value[Symbol.asyncIterator] === 'function') return Readable.from(value);
  throw badRequest('Expected a readable stream, Buffer, string, Uint8Array, or async iterable');
}

export function inputSize(value) {
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) return value.byteLength;
  if (typeof value === 'string') return Buffer.byteLength(value);
  return null;
}

export class HashingTransform extends Transform {
  constructor(algorithm = 'sha256', options = {}) {
    super(options.streamOptions || {});
    this.algorithm = algorithm;
    this.hash = crypto.createHash(algorithm);
    this.bytes = 0;
    this._digest = null;
  }

  _transform(chunk, enc, cb) {
    try {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, enc);
      this.bytes += buf.length;
      this.hash.update(buf);
      cb(null, chunk);
    } catch (err) {
      cb(err);
    }
  }

  _flush(cb) {
    try {
      this._digest = this.hash.digest('hex');
      cb();
    } catch (err) {
      cb(err);
    }
  }

  digest() {
    return this._digest;
  }
}

export class ByteLimitTransform extends Transform {
  constructor(maxBytes = 0, options = {}) {
    super(options.streamOptions || {});
    this.maxBytes = Number(maxBytes) > 0 ? Number(maxBytes) : 0;
    this.bytes = 0;
  }

  _transform(chunk, enc, cb) {
    const len = Buffer.isBuffer(chunk) ? chunk.length : Buffer.byteLength(chunk, enc);
    this.bytes += len;
    if (this.maxBytes > 0 && this.bytes > this.maxBytes) {
      cb(tooLarge(`Payload exceeded maxBytes=${this.maxBytes}`, { maxBytes: this.maxBytes, bytes: this.bytes }));
      return;
    }
    cb(null, chunk);
  }
}

export class OperationActivityTransform extends Transform {
  constructor(operation, options = {}) {
    super(options.streamOptions || {});
    this.operation = operation || null;
    this.deliveryState = options.deliveryState || DeliveryState.WRITTEN;
    this._started = false;
  }

  _transform(chunk, enc, cb) {
    try {
      const bytes = Buffer.isBuffer(chunk) ? chunk.length : Buffer.byteLength(chunk, enc);
      if (!this._started) {
        this._started = true;
        this.operation?.markDelivery?.(this.deliveryState);
      }
      this.operation?.addBytes?.(bytes);
      cb(null, chunk);
    } catch (error) {
      cb(error);
    }
  }
}

export async function collectStream(stream, options = {}) {
  if (!stream || typeof stream.on !== 'function') return { buffer: Buffer.alloc(0), bytes: 0, truncated: false };
  const configured = options.maxBytes;
  const hasLimit = configured !== undefined && configured !== null;
  const maxBytes = hasLimit ? Math.max(0, Number(configured) || 0) : Number.POSITIVE_INFINITY;
  const truncate = options.truncate === true;
  const chunks = [];
  let stored = 0;
  let total = 0;
  for await (const chunk of stream) {
    if (options.signal?.aborted) throw options.signal.reason instanceof Error ? options.signal.reason : aborted();
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (hasLimit && total > maxBytes && !truncate) {
      stream.destroy?.();
      throw tooLarge(`Stream exceeded maxBytes=${maxBytes}`, { maxBytes, bytes: total });
    }
    const storageLimit = hasLimit ? maxBytes : Number.POSITIVE_INFINITY;
    if (stored < storageLimit) {
      const remaining = storageLimit - stored;
      const storedChunk = buf.length > remaining ? buf.subarray(0, remaining) : buf;
      if (storedChunk.length) chunks.push(storedChunk);
      stored += storedChunk.length;
    }
  }
  return {
    buffer: Buffer.concat(chunks, stored),
    bytes: total,
    truncated: hasLimit && total > maxBytes,
  };
}

export async function drainStream(stream, maxBytes = 64 * 1024, options = {}) {
  const result = await collectStream(stream, {
    ...options,
    maxBytes,
    truncate: true,
  });
  return result.buffer;
}

export async function readStreamBuffer(stream, maxBytes, options = {}) {
  const maximum = Number(maxBytes);
  if (!Number.isFinite(maximum) || maximum < 1) throw badRequest('readStreamBuffer requires an explicit positive maxBytes limit');
  const result = await collectStream(stream, {
    ...options,
    maxBytes: maximum,
    truncate: false,
  });
  return result.buffer;
}

export function destroyOnAbort(stream, signal) {
  if (!stream || !signal) return () => {};
  const onAbort = () => {
    const reason = signal.reason instanceof Error ? signal.reason : aborted();
    if (!stream.destroyed) stream.destroy(reason);
  };
  if (signal.aborted) queueMicrotask(onAbort);
  else signal.addEventListener('abort', onAbort, { once: true });
  const dispose = () => signal.removeEventListener('abort', onAbort);
  stream.once?.('close', dispose);
  stream.once?.('end', dispose);
  return dispose;
}

export function makePassThrough(options = {}) {
  return new PassThrough(options);
}

export { pipeline };
```

## Change 47: `src/fs/src/fs/utils/xml.js`

**File**: `src/fs/src/fs/utils/xml.js`

**Anchor**: Locate this exact line or block:

```js
'use strict';

export function escapeXml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function decodeXml(value) {
  return String(value ?? '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

export function textBetween(xml, tag) {
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, 'i');
  const m = re.exec(String(xml ?? ''));
  return m ? decodeXml(m[1].trim()) : '';
}

export function blocks(xml, tag) {
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, 'gi');
  const out = [];
  let m;
  const s = String(xml ?? '');
  while ((m = re.exec(s))) out.push(m[1]);
  return out;
}

export function parseObjectListXml(xml) {
  const items = [];
  for (const block of blocks(xml, 'Contents')) {
    const key = textBetween(block, 'Key') || textBetween(block, 'Name');
    if (!key) continue;
    items.push({
      key,
      name: key.split('/').filter(Boolean).pop() || key,
      type: 'file',
      size: Number(textBetween(block, 'Size') || 0),
      etag: textBetween(block, 'ETag').replace(/^"|"$/g, '') || null,
      lastModified: textBetween(block, 'LastModified') || null,
      storageClass: textBetween(block, 'StorageClass') || null,
    });
  }

  for (const block of blocks(xml, 'Blob')) {
    const key = textBetween(block, 'Name');
    if (!key) continue;
    const props = textBetween(block, 'Properties') ? block : block;
    items.push({
      key,
      name: key.split('/').filter(Boolean).pop() || key,
      type: 'file',
      size: Number(textBetween(props, 'Content-Length') || 0),
      etag: textBetween(props, 'Etag') || textBetween(props, 'ETag') || null,
      lastModified: textBetween(props, 'Last-Modified') || null,
    });
  }

  for (const block of blocks(xml, 'CommonPrefixes')) {
    const prefix = textBetween(block, 'Prefix');
    if (prefix) items.push({ key: prefix, name: prefix.split('/').filter(Boolean).pop() || prefix, type: 'dir' });
  }

  for (const block of blocks(xml, 'BlobPrefix')) {
    const prefix = textBetween(block, 'Name');
    if (prefix) items.push({ key: prefix, name: prefix.split('/').filter(Boolean).pop() || prefix, type: 'dir' });
  }

  const nextCursor = textBetween(xml, 'NextContinuationToken') || textBetween(xml, 'NextMarker') || '';
  const truncated = /<IsTruncated>\s*true\s*<\/IsTruncated>/i.test(String(xml ?? '')) || Boolean(nextCursor);
  return { items, nextCursor: nextCursor || null, truncated };
}
```

**Action**: Replace it with:

**Payload**:

```js
'use strict';

import { badRequest, tooLarge } from '../errors.js';

const UNSAFE_DECLARATION = /<!\s*(?:DOCTYPE|ENTITY|ELEMENT|ATTLIST|NOTATION)\b/i;
const TAG_PATTERN = /<\/?([A-Za-z_][A-Za-z0-9_.:-]*)(?:\s[^<>]*?)?\s*\/?>/g;

export function assertSafeXml(xml, options = {}) {
  const value = String(xml ?? '');
  const maxBytes = Math.max(1024, Number(options.maxBytes) || 2 * 1024 * 1024);
  const bytes = Buffer.byteLength(value);
  if (bytes > maxBytes) throw tooLarge(`XML payload exceeded maxBytes=${maxBytes}`, { bytes, maxBytes });
  if (UNSAFE_DECLARATION.test(value)) {
    throw badRequest('Unsafe XML declarations are not allowed.', { code: 'RNFS_XML_DECLARATION_DENIED' });
  }

  const maxTags = Math.max(1, Number(options.maxTags) || 100_000);
  const maxDepth = Math.max(1, Number(options.maxDepth) || 64);
  let tags = 0;
  let depth = 0;
  let match;
  TAG_PATTERN.lastIndex = 0;
  while ((match = TAG_PATTERN.exec(value))) {
    tags++;
    if (tags > maxTags) throw tooLarge('XML tag count exceeded the configured limit.', { maxTags });
    const token = match[0];
    if (/^<\//.test(token)) depth = Math.max(0, depth - 1);
    else if (!/\/\s*>$/.test(token) && !/^<\?/.test(token)) {
      depth++;
      if (depth > maxDepth) throw badRequest('XML nesting depth exceeded the configured limit.', { maxDepth });
    }
  }
  return { bytes, tags, maxDepthObserved: depth };
}

export function escapeXml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function decodeXml(value) {
  return String(value ?? '')
    .replace(/&#x([0-9a-f]+);/gi, (_match, hex) => safeCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_match, decimal) => safeCodePoint(Number.parseInt(decimal, 10)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function safeCodePoint(value) {
  if (!Number.isInteger(value) || value < 0 || value > 0x10ffff || (value >= 0xd800 && value <= 0xdfff)) return '\uFFFD';
  return String.fromCodePoint(value);
}

function safeTag(tag) {
  const value = String(tag || '');
  if (!/^[A-Za-z_][A-Za-z0-9_.:-]*$/.test(value)) throw badRequest(`Invalid XML tag '${value}'.`);
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function textBetween(xml, tag) {
  const safe = safeTag(tag);
  const re = new RegExp(`<${safe}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${safe}>`, 'i');
  const match = re.exec(String(xml ?? ''));
  return match ? decodeXml(match[1].trim()) : '';
}

export function blocks(xml, tag) {
  const safe = safeTag(tag);
  const re = new RegExp(`<${safe}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${safe}>`, 'gi');
  const output = [];
  let match;
  const value = String(xml ?? '');
  while ((match = re.exec(value))) output.push(match[1]);
  return output;
}

export function parseObjectListXml(xml, options = {}) {
  assertSafeXml(xml, options);
  const items = [];
  const maxItems = Math.max(1, Number(options.maxItems) || 10_000);
  const push = (item) => {
    if (items.length >= maxItems) throw tooLarge('XML object list exceeded maxItems.', { maxItems });
    items.push(item);
  };

  for (const block of blocks(xml, 'Contents')) {
    const key = textBetween(block, 'Key') || textBetween(block, 'Name');
    if (!key) continue;
    push({
      key,
      name: key.split('/').filter(Boolean).pop() || key,
      type: 'file',
      size: Number(textBetween(block, 'Size') || 0),
      etag: textBetween(block, 'ETag').replace(/^"|"$/g, '') || null,
      lastModified: textBetween(block, 'LastModified') || null,
      storageClass: textBetween(block, 'StorageClass') || null,
    });
  }

  for (const block of blocks(xml, 'Blob')) {
    const key = textBetween(block, 'Name');
    if (!key) continue;
    push({
      key,
      name: key.split('/').filter(Boolean).pop() || key,
      type: 'file',
      size: Number(textBetween(block, 'Content-Length') || 0),
      etag: textBetween(block, 'Etag') || textBetween(block, 'ETag') || null,
      lastModified: textBetween(block, 'Last-Modified') || null,
    });
  }

  for (const block of blocks(xml, 'CommonPrefixes')) {
    const prefix = textBetween(block, 'Prefix');
    if (prefix) push({ key: prefix, name: prefix.split('/').filter(Boolean).pop() || prefix, type: 'dir' });
  }

  for (const block of blocks(xml, 'BlobPrefix')) {
    const prefix = textBetween(block, 'Name');
    if (prefix) push({ key: prefix, name: prefix.split('/').filter(Boolean).pop() || prefix, type: 'dir' });
  }

  const nextCursor = textBetween(xml, 'NextContinuationToken') || textBetween(xml, 'NextMarker') || '';
  const truncated = /<IsTruncated>\s*true\s*<\/IsTruncated>/i.test(String(xml ?? '')) || Boolean(nextCursor);
  return { items, nextCursor: nextCursor || null, truncated };
}
```

## Change 48: `src/foundation/providers/RNFSServiceProvider.js`

**File**: `src/foundation/providers/RNFSServiceProvider.js`

**Anchor**: Locate this exact line or block:

```js
'use strict';
// src/foundation/providers/RNFSServiceProvider.js
import path from 'node:path';
import { allowsBackgroundAutoStart } from '../lifecycle/InvocationContext.js';
import { createRNFS } from '#fs';

const TRUE = new Set(['1', 'true', 'yes', 'y', 'on', 'enabled', 'enable']);
const FALSE = new Set(['0', 'false', 'no', 'n', 'off', 'disabled', 'disable']);
const SECRET_KEY = /secret|token|password|private.?key|access.?key|credential|account.?key|sas|signature/i;
const S3_LIKE = new Set([
  's3', 'aws', 'spaces', 'digitalocean', 'digital-ocean', 'digitalocean-spaces',
  'digital-ocean-spaces', 'do', 'r2', 'cloudflare', 'cloudflare-r2', 'wasabi',
  'b2', 'backblaze', 'backblaze-b2', 'linode', 'linode-objects',
  'linode-object-storage', 'vultr', 'vultr-objects', 'scaleway', 'scaleway-objects',
  'minio', 'ceph', 'radosgw', 'garage', 'seaweedfs', 'oracle', 'oci',
  'google-s3', 'gcs-s3', 's3-compatible', 's3compatible', 's3compat',
  'object', 'objectstorage',
]);
const GCS_LIKE = new Set(['gcs', 'google', 'gcp', 'google-cloud-storage', 'firebase']);
const AZURE_LIKE = new Set(['azure', 'abs', 'blob', 'azure-blob']);
const WEBDAV_LIKE = new Set(['webdav', 'dav']);
const HTTP_LIKE = new Set(['http', 'https', 'cdn']);


const RESERVED_FILESYSTEM_SECTIONS = new Set([
  'enabled',
  'default',
  'failFast',
  'strictConfig',
  'autoDisableIncompleteMounts',
  'bootTimeoutMs',
  'closeTimeoutMs',
  'audit',
  'limits',
  'encryption',
  'health',
  'metrics',
  'tenancy',
  'policies',
  'metadata',
  'links',
]);

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
}

function clone(value) {
  if (Array.isArray(value)) return value.map(clone);
  if (isPlainObject(value)) {
    const out = {};
    for (const [key, item] of Object.entries(value)) out[key] = clone(item);
    return out;
  }
  return value;
}

function deepMerge(base, ...sources) {
  const out = clone(isPlainObject(base) ? base : {});

  for (const source of sources) {
    if (!isPlainObject(source)) continue;

    for (const [key, value] of Object.entries(source)) {
      if (value === undefined) continue;
      if (isPlainObject(value) && isPlainObject(out[key])) out[key] = deepMerge(out[key], value);
      else out[key] = clone(value);
    }
  }

  return out;
}

function envString(name, fallback = undefined) {
  const value = process.env[name];
  if (value === undefined || value === null) return fallback;
  const str = String(value).trim();
  return str === '' ? fallback : str;
}

function envBool(name, fallback = undefined) {
  const value = envString(name);
  if (value === undefined) return fallback;
  const normalized = value.toLowerCase();
  if (TRUE.has(normalized)) return true;
  if (FALSE.has(normalized)) return false;
  return fallback;
}

function envInt(name, fallback = undefined) {
  const value = envString(name);
  if (value === undefined) return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.trunc(parsed) : fallback;
}

function parseBytes(value, fallback = 0) {
  if (value === undefined || value === null || value === '') return fallback;
  if (typeof value === 'number') return Number.isFinite(value) ? Math.max(0, Math.trunc(value)) : fallback;

  const match = /^\s*(\d+(?:\.\d+)?)\s*(b|kb|kib|mb|mib|gb|gib|tb|tib)?\s*$/i.exec(String(value));
  if (!match) return fallback;

  const amount = Number(match[1]);
  const unit = String(match[2] || 'b').toLowerCase();
  const scale = unit === 'tb' || unit === 'tib' ? 1024 ** 4
    : unit === 'gb' || unit === 'gib' ? 1024 ** 3
      : unit === 'mb' || unit === 'mib' ? 1024 ** 2
        : unit === 'kb' || unit === 'kib' ? 1024
          : 1;

  return Number.isFinite(amount) ? Math.max(0, Math.trunc(amount * scale)) : fallback;
}

function safeHas(app, key) {
  try { return !!app?.container?.has?.(key); } catch { return false; }
}

function safeResolve(app, key, fallback = null) {
  try {
    if (safeHas(app, key) || key === 'config' || key === 'app') {
      const value = app?.resolve?.(key);
      return value === undefined || value === null ? fallback : value;
    }
  } catch {}
  return fallback;
}

function safeConfigGet(config, key, fallback = undefined) {
  try {
    if (config && typeof config.get === 'function') {
      const value = config.get(key, fallback);
      return value === undefined ? fallback : value;
    }
  } catch {}
  return fallback;
}

function loggerCall(logger, method, ...args) {
  try {
    const fn = logger?.[method] || logger?.log;
    if (typeof fn === 'function') fn.apply(logger, args);
  } catch {}
}

function normalizeDriver(driver) {
  return String(driver || 'local').trim().toLowerCase();
}

function normalizeMountName(name) {
  return String(name || '').trim();
}

function normalizeObjectPath(value) {
  let out = String(value || '').replace(/\\/g, '/');
  out = out.replace(/^\/+/, '').replace(/\/+/g, '/');
  return out;
}

function uriForMount(mountName, mountCfg, objectPath = '') {
  const driver = normalizeDriver(mountCfg?.driver || mountCfg?.type);
  const scheme = mountCfg?.scheme || defaultSchemeForDriver(driver);
  return `${scheme}://${mountName}/${normalizeObjectPath(objectPath)}`;
}

function defaultSchemeForDriver(driver) {
  if (driver === 'local' || driver === 'file') return 'local';
  if (GCS_LIKE.has(driver)) return 'gcs';
  if (AZURE_LIKE.has(driver)) return 'azure';
  if (WEBDAV_LIKE.has(driver)) return 'webdav';
  if (driver === 'memory' || driver === 'mem' || driver === 'testing') return 'memory';
  if (HTTP_LIKE.has(driver)) return driver === 'https' ? 'https' : 'http';
  return 's3';
}

function isProd() {
  const env = String(process.env.APP_ENV || process.env.NODE_ENV || 'development').toLowerCase();
  return env === 'production' || env === 'prod';
}

function redact(value) {
  if (Array.isArray(value)) return value.map(redact);
  if (!isPlainObject(value)) return value;

  const out = {};
  for (const [key, item] of Object.entries(value)) {
    out[key] = SECRET_KEY.test(key) ? '[redacted]' : redact(item);
  }
  return out;
}

function credentialValue(cfg, key) {
  return cfg?.[key] ?? cfg?.credentials?.[key];
}

function hasCredentialPair(cfg) {
  return !!(credentialValue(cfg, 'accessKeyId') && credentialValue(cfg, 'secretAccessKey'));
}

function missingRequiredFields(name, cfg, defaultDisk) {
  const driver = normalizeDriver(cfg.driver || cfg.type);
  const missing = [];

  if (driver === 'local' || driver === 'file') {
    if (!cfg.root) missing.push('root');
    return missing;
  }

  if (driver === 'memory' || driver === 'mem' || driver === 'testing') return missing;

  if (S3_LIKE.has(driver)) {
    if (!cfg.bucket) missing.push('bucket');
    if ((driver === 'r2' || driver === 'cloudflare' || driver === 'cloudflare-r2') && !cfg.accountId && !cfg.endpoint) {
      missing.push('accountId|endpoint');
    }
    if (!hasCredentialPair(cfg)) missing.push('accessKeyId+secretAccessKey');
    return missing;
  }

  if (GCS_LIKE.has(driver)) {
    if (!cfg.bucket) missing.push('bucket');
    if (!cfg.clientEmail && !cfg.credentials?.clientEmail) missing.push('clientEmail');
    if (!cfg.privateKey && !cfg.credentials?.privateKey) missing.push('privateKey');
    return missing;
  }

  if (AZURE_LIKE.has(driver)) {
    if (!cfg.account) missing.push('account');
    if (!cfg.container) missing.push('container');
    if (!cfg.accountKey && !cfg.credentials?.accountKey) missing.push('accountKey');
    return missing;
  }

  if (WEBDAV_LIKE.has(driver) || HTTP_LIKE.has(driver)) {
    if (!cfg.baseUrl && !cfg.url && !cfg.endpoint) missing.push('baseUrl|url|endpoint');
    return missing;
  }

  if (name === defaultDisk && !cfg.driver) missing.push('driver');
  return missing;
}

function normalizePrivateKey(value) {
  if (typeof value !== 'string') return value;
  return value.includes('\\n') ? value.replace(/\\n/g, '\n') : value;
}

function bindSingleton(app, key, factory) {
  if (typeof app?.singleton === 'function') return app.singleton(key, factory);
  return app?.container?.singleton?.(key, factory);
}

function defineAppHelper(app, key, value) {
  if (!app || typeof app[key] === 'function') return;
  try {
    Object.defineProperty(app, key, {
      configurable: true,
      enumerable: false,
      writable: false,
      value,
    });
  } catch {}
}

function applyContainerAlias(app, alias, target) {
  try {
    if (typeof app?.container?.alias === 'function') app.container.alias(alias, target);
  } catch {}
}

class TimeoutError extends Error {
  constructor(message) {
    super(message);
    this.name = 'TimeoutError';
    this.code = 'RNFS_PROVIDER_TIMEOUT';
  }
}

export class RawNodeStorageManager {
  constructor(provider) {
    this.provider = provider;
    this._disks = new Map();
  }

  engine() { return this.provider.fs(); }
  config() { return this.provider.config(); }
  defaultDisk() { return this.config().default; }
  mountUri(name, objectPath = '') { return this.provider.mountUri(name, objectPath); }

  disk(name = this.defaultDisk()) {
    const diskName = normalizeMountName(name || this.defaultDisk());
    if (!this._disks.has(diskName)) this._disks.set(diskName, new RawNodeStorageDisk(this.provider, diskName));
    return this._disks.get(diskName);
  }

  forTenant(tenantId, options = {}) {
    return new RawNodeTenantStorageManager(this.provider, String(tenantId || '').trim(), options);
  }

  read(uri, opts, ctx) { return this.engine().read(uri, opts, ctx); }
  get(uri, opts, ctx) { return this.read(uri, opts, ctx); }
  write(uri, input, opts, ctx) { return this.engine().write(uri, input, opts, ctx); }
  put(uri, input, opts, ctx) { return this.write(uri, input, opts, ctx); }
  append(uri, input, opts, ctx) { return this.engine().append(uri, input, opts, ctx); }
  copy(src, dst, opts, ctx) { return this.engine().copy(src, dst, opts, ctx); }
  move(src, dst, opts, ctx) { return this.engine().move(src, dst, opts, ctx); }
  remove(uri, opts, ctx) { return this.engine().remove(uri, opts, ctx); }
  delete(uri, opts, ctx) { return this.remove(uri, opts, ctx); }
  mkdir(uri, opts, ctx) { return this.engine().mkdir(uri, opts, ctx); }
  exists(uri, opts, ctx) { return this.engine().exists(uri, opts, ctx); }
  stat(uri, opts, ctx) { return this.engine().stat(uri, opts, ctx); }
  list(uri, opts, ctx) { return this.engine().list(uri, opts, ctx); }
  presign(uri, opts, ctx) { return this.engine().presign(uri, opts, ctx); }
  temporaryUrl(uri, opts = {}, ctx) { return this.presign(uri, { method: 'GET', ...opts }, ctx); }
  setMetadata(uri, patch, opts, ctx) { return this.engine().setMetadata(uri, patch, opts, ctx); }
  getMetadata(uri, opts, ctx) { return this.engine().getMetadata(uri, opts, ctx); }
  search(filter, opts, ctx) { return this.engine().search(filter, opts, ctx); }
  metrics() { return this.provider.metrics(); }
  health(opts) { return this.provider.health(opts); }
}

export class RawNodeStorageDisk {
  constructor(provider, name, prefix = '') {
    this.provider = provider;
    this.name = name;
    this.prefix = normalizeObjectPath(prefix);
  }

  uri(objectPath = '') {
    const pathPart = normalizeObjectPath([this.prefix, objectPath].filter(Boolean).join('/'));
    return this.provider.mountUri(this.name, pathPart);
  }

  read(path, opts, ctx) { return this.provider.fs().read(this.uri(path), opts, ctx); }
  get(path, opts, ctx) { return this.read(path, opts, ctx); }
  write(path, input, opts, ctx) { return this.provider.fs().write(this.uri(path), input, opts, ctx); }
  put(path, input, opts, ctx) { return this.write(path, input, opts, ctx); }
  append(path, input, opts, ctx) { return this.provider.fs().append(this.uri(path), input, opts, ctx); }
  remove(path, opts, ctx) { return this.provider.fs().remove(this.uri(path), opts, ctx); }
  delete(path, opts, ctx) { return this.remove(path, opts, ctx); }
  mkdir(path = '', opts, ctx) { return this.provider.fs().mkdir(this.uri(path), opts, ctx); }
  exists(path, opts, ctx) { return this.provider.fs().exists(this.uri(path), opts, ctx); }
  stat(path, opts, ctx) { return this.provider.fs().stat(this.uri(path), opts, ctx); }
  list(path = '', opts, ctx) { return this.provider.fs().list(this.uri(path), opts, ctx); }
  presign(path, opts, ctx) { return this.provider.fs().presign(this.uri(path), opts, ctx); }
  temporaryUrl(path, opts = {}, ctx) { return this.presign(path, { method: 'GET', ...opts }, ctx); }
  setMetadata(path, patch, opts, ctx) { return this.provider.fs().setMetadata(this.uri(path), patch, opts, ctx); }
  getMetadata(path, opts, ctx) { return this.provider.fs().getMetadata(this.uri(path), opts, ctx); }
  copy(srcPath, dstPath, opts, ctx) { return this.provider.fs().copy(this.uri(srcPath), this.uri(dstPath), opts, ctx); }
  move(srcPath, dstPath, opts, ctx) { return this.provider.fs().move(this.uri(srcPath), this.uri(dstPath), opts, ctx); }
}

export class RawNodeTenantStorageManager {
  constructor(provider, tenantId, { prefix = 'tenants' } = {}) {
    if (!tenantId) throw new Error('[RNFS] tenantId is required for tenant storage');
    this.provider = provider;
    this.tenantId = tenantId.replace(/[^a-zA-Z0-9_.-]/g, '_');
    this.prefix = normalizeObjectPath(`${prefix}/${this.tenantId}`);
    this._disks = new Map();
  }

  disk(name = this.provider.config().default) {
    const diskName = normalizeMountName(name || this.provider.config().default);
    if (!this._disks.has(diskName)) {
      this._disks.set(diskName, new RawNodeStorageDisk(this.provider, diskName, this.prefix));
    }
    return this._disks.get(diskName);
  }
}

export class RNFSServiceProvider {
  static dependencies = ['app'];
  static priority = 9;
  static provides = [
    'fs',
    'rnfs',
    'filesystem',
    'storage',
    'files',
    'storage.manager',
    'fs.config',
    'fs.health',
    'fs.metrics',
  ];

  constructor(app) {
    this.app = app;
    this._fs = null;
    this._storage = null;
    this._config = null;
    this._booted = false;
    this._closed = false;
    this._closing = null;
    this._bootError = null;
    this._healthTimer = null;
    this._healthRunning = false;
    this._boundEvents = false;
  }

  register() {
    const app = this.app;

    // bindSingleton(app, 'fs.config', () => this.config());
    // bindSingleton(app, 'fs', () => this.fs());
    // bindSingleton(app, 'rnfs', () => this.fs());
    // bindSingleton(app, 'filesystem', () => this.fs());
    // bindSingleton(app, 'storage.manager', () => this.storage());
    // bindSingleton(app, 'storage', () => this.storage());
    // bindSingleton(app, 'files', () => this.storage());
    // bindSingleton(app, 'fs.health', () => ({ check: (options = {}) => this.health(options) }));
    // bindSingleton(app, 'fs.metrics', () => ({
    //   snapshot: () => this.metrics(),
    //   prometheus: (options = {}) => this.prometheus(options),
    // }));

    // applyContainerAlias(app, 'Storage', 'storage');
    // applyContainerAlias(app, 'FileSystem', 'fs');


        // Raw RNFS engine bindings.
    bindSingleton(app, 'fs.config', () => this.config());
    bindSingleton(app, 'fs', () => this.fs());
    bindSingleton(app, 'rnfs', () => this.fs());
    bindSingleton(app, 'RNFS', () => this.fs());
    bindSingleton(app, 'filesystem', () => this.fs());
    bindSingleton(app, 'FileSystem', () => this.fs());

    // Laravel-like Storage manager bindings.
    bindSingleton(app, 'storage.manager', () => this.storage());
    bindSingleton(app, 'storage', () => this.storage());
    bindSingleton(app, 'Storage', () => this.storage());
    bindSingleton(app, 'files', () => this.storage());
    bindSingleton(app, 'Files', () => this.storage());

    // Ops bindings.
    bindSingleton(app, 'fs.health', () => ({ check: (options = {}) => this.health(options) }));
    bindSingleton(app, 'fs.metrics', () => ({
      snapshot: () => this.metrics(),
      prometheus: (options = {}) => this.prometheus(options),
    }));

    applyContainerAlias(app, 'Storage', 'storage');
    applyContainerAlias(app, 'FileSystem', 'fs');
    applyContainerAlias(app, 'RNFS', 'fs');
    applyContainerAlias(app, 'Files', 'files');

    defineAppHelper(app, 'fs', () => this.fs());
    defineAppHelper(app, 'storage', () => this.storage());
    defineAppHelper(app, 'disk', (name) => this.storage().disk(name));
  }

  async init() {
    this.config();
    await this._dispatch('fs:provider:init', {
      default: this._config.default,
      mounts: Object.keys(this._config.mounts || {}),
    });
  }

  async boot(context = {}) {
    if (this._booted) return;
    const startBackground = context.startBackground ?? allowsBackgroundAutoStart(this.app);

    const cfg = this.config();
    if (cfg.enabled === false) {
      loggerCall(this._logger(), 'warn', '[RNFS] Filesystem provider is disabled by configuration.');
      await this._dispatch('fs:disabled', { reason: 'configuration' });
      return;
    }

    await this._dispatch('fs:booting', { default: cfg.default, mounts: Object.keys(cfg.mounts || {}) });

    try {
      const fs = this.fs();
      await this._withTimeout(Promise.resolve(fs.init?.()), cfg.bootTimeoutMs, 'RNFS init');
      this._booted = true;
      this._closed = false;
      this._bootError = null;
      this._bindFsEvents();
      if (startBackground) this._startHealthHeartbeat();

      loggerCall(this._logger(), 'info', '[RNFS] Ready', {
        default: cfg.default,
        mounts: Object.keys(cfg.mounts || {}),
      });

      await this._dispatch('fs:ready', { default: cfg.default, mounts: Object.keys(cfg.mounts || {}) });
    } catch (error) {
      this._bootError = error;
      loggerCall(this._logger(), 'error', '[RNFS] Boot failed', error);
      await this._dispatch('fs:failed', { error });
      if (cfg.failFast !== false) throw error;
    }
  }

  async teardown() {
    if (this._closing) return this._closing;

    this._closing = (async () => {
      this._stopHealthHeartbeat();

      const fs = this._fs;
      if (!fs || this._closed) return;

      const cfg = this._config || {};
      await this._dispatch('fs:closing', { default: cfg.default });

      try {
        await this._withTimeout(Promise.resolve(fs.close?.()), cfg.closeTimeoutMs || 10_000, 'RNFS close');
        this._closed = true;
        this._booted = false;
        await this._dispatch('fs:closed', { default: cfg.default });
      } catch (error) {
        loggerCall(this._logger(), 'error', '[RNFS] Close failed', error);
        await this._dispatch('fs:close:failed', { error });
        throw error;
      }
    })().finally(() => {
      this._closing = null;
    });

    return this._closing;
  }

  config() {
    if (this._config) return this._config;
    this._config = this._resolveConfig();
    return this._config;
  }

  fs() {
    if (this._fs) return this._fs;

    const cfg = this.config();
    const logger = this._logger();
    const keyResolver = this._resolveKeyResolver(cfg);

    this._fs = createRNFS({
      ...cfg,
      app: this.app,
      logger,
      keyResolver,
    });

    return this._fs;
  }

  storage() {
    if (!this._storage) this._storage = new RawNodeStorageManager(this);
    return this._storage;
  }

  mountUri(mountName, objectPath = '') {
    const cfg = this.config();
    const name = normalizeMountName(mountName || cfg.default);
    const mount = cfg.mounts?.[name];
    if (!mount) throw new Error(`[RNFS] Unknown filesystem mount '${name}'.`);
    return uriForMount(name, mount, objectPath);
  }

  metrics() {
    const fs = this._fs;
    if (!fs) return { counters: {}, gauges: {}, histograms: {} };
    if (typeof fs.snapshotMetrics === 'function') return fs.snapshotMetrics();
    if (typeof fs.metrics?.snapshot === 'function') return fs.metrics.snapshot();
    return { counters: {}, gauges: {}, histograms: {} };
  }

  prometheus(options = {}) {
    const cfg = this.config();
    const fs = this._fs;
    const opts = { prefix: cfg.metrics?.prefix || 'rawnode_fs', ...options };
    if (fs && typeof fs.prometheusMetrics === 'function') return fs.prometheusMetrics(opts);
    if (fs && typeof fs.metrics?.prometheus === 'function') return fs.metrics.prometheus(opts);
    return '';
  }

  async health(options = {}) {
    const cfg = this.config();
    const fs = this._fs;
    const probe = options.probe ?? cfg.health?.probe ?? false;
    const timeoutMs = Number(options.timeoutMs || cfg.health?.timeoutMs || 1_000);

    const result = {
      service: 'rnfs',
      status: 'ok',
      enabled: cfg.enabled !== false,
      ready: this._booted && !!fs,
      default: cfg.default,
      bootError: this._bootError ? this._serializeError(this._bootError) : null,
      mounts: {},
      metrics: options.metrics === true ? this.metrics() : undefined,
      checkedAt: new Date().toISOString(),
    };

    if (cfg.enabled === false) result.status = 'disabled';
    if (!fs && cfg.enabled !== false) result.status = 'down';
    if (this._bootError) result.status = 'down';

    const mounts = fs?.mounts instanceof Map ? fs.mounts : new Map();
    for (const [name, mount] of mounts.entries()) {
      const entry = {
        status: 'ok',
        name,
        scheme: mount.scheme || null,
        driver: mount.driverName || mount.driver?.constructor?.name || null,
        readOnly: mount.driver?.readOnly === true,
        capabilities: mount.driver?.capabilities ? [...mount.driver.capabilities] : [],
      };

      if (probe) {
        try {
          await this._withTimeout(this._probeMount(name, mount, cfg), timeoutMs, `RNFS health probe ${name}`);
        } catch (error) {
          entry.status = 'down';
          entry.error = this._serializeError(error);
          if (result.status === 'ok') result.status = 'degraded';
        }
      }

      result.mounts[name] = entry;
    }

    if (cfg.enabled !== false && Object.keys(result.mounts).length === 0) result.status = 'down';
    if (result.status === 'ok' && result.ready === false && cfg.enabled !== false) result.status = 'degraded';

    return result;
  }

  _resolveConfig() {
    const app = this.app;
    const logger = this._logger();
    const config = safeResolve(app, 'config', null);
    const fromFs = safeConfigGet(config, 'fs', {});
    const fromFilesystem = safeConfigGet(config, 'filesystem', {});
    const fromFilesystems = safeConfigGet(config, 'filesystems', {});

    const production = isProd();
    const base = {
      enabled: true,
      default: 'local',
      failFast: production,
      strictConfig: false,
      autoDisableIncompleteMounts: true,
      bootTimeoutMs: 15_000,
      closeTimeoutMs: 10_000,
      audit: { enabled: true, dir: './storage/logs/rnfs' },
      limits: { maxBytes: 0 },
      encryption: { enabled: false },
      metadata: { driver: 'memory', collection: 'rnfs_objects' },
      policies: { defaultEffect: 'allow', roles: {}, rules: [] },
      health: { enabled: true, probe: false, timeoutMs: 1_000, heartbeatMs: 0, probeUris: {} },
      metrics: { enabled: true, prefix: 'rawnode_fs', historyLimit: 2048 },
      tenancy: { enabled: true, prefix: 'tenants' },
      mounts: {},
    };

    let cfg = deepMerge(base, fromFilesystems, fromFs, fromFilesystem);

    cfg.enabled = envBool('FS_ENABLED', cfg.enabled);
    cfg.default = envString('FS_DEFAULT_DISK', envString('FILESYSTEM_DISK', cfg.default));
    cfg.failFast = envBool('FS_FAIL_FAST', cfg.failFast);
    cfg.strictConfig = envBool('FS_STRICT_CONFIG', cfg.strictConfig);
    cfg.autoDisableIncompleteMounts = envBool('FS_AUTO_DISABLE_INCOMPLETE_MOUNTS', cfg.autoDisableIncompleteMounts);
    cfg.bootTimeoutMs = envInt('FS_BOOT_TIMEOUT_MS', cfg.bootTimeoutMs);
    cfg.closeTimeoutMs = envInt('FS_CLOSE_TIMEOUT_MS', cfg.closeTimeoutMs);
    cfg.audit.enabled = envBool('FS_AUDIT', cfg.audit.enabled);
    cfg.audit.dir = envString('FS_AUDIT_DIR', cfg.audit.dir);
    cfg.limits.maxBytes = parseBytes(envString('FS_MAX_BYTES'), parseBytes(cfg.limits.maxBytes, 0));
    cfg.encryption.enabled = envBool('FS_ENCRYPTION', cfg.encryption.enabled);
    cfg.metadata.driver = envString('FS_METADATA_DRIVER', cfg.metadata.driver);
    cfg.metadata.collection = envString('FS_METADATA_COLLECTION', cfg.metadata.collection);
    cfg.health.probe = envBool('FS_HEALTH_PROBE', cfg.health.probe);
    cfg.health.timeoutMs = envInt('FS_HEALTH_TIMEOUT_MS', cfg.health.timeoutMs);
    cfg.health.heartbeatMs = envInt('FS_HEALTH_HEARTBEAT_MS', cfg.health.heartbeatMs);
    cfg.metrics.prefix = envString('FS_METRICS_PREFIX', cfg.metrics.prefix);

    if (!isPlainObject(cfg.mounts) || Object.keys(cfg.mounts).length === 0) {
      cfg.mounts = {
        local: {
          driver: 'local',
          root: process.env.FS_LOCAL_ROOT || './storage/app',
          fsync: process.env.FS_LOCAL_FSYNC !== 'false',
          followSymlinks: false,
        },
      };
      cfg.default = cfg.default || 'local';
    }

    cfg.mounts = this._normalizeMounts(cfg, logger);

    if (!cfg.mounts[cfg.default]) {
      const message = `[RNFS] Default filesystem disk '${cfg.default}' is not configured or was disabled.`;
      if (cfg.failFast !== false) throw new Error(message);
      loggerCall(logger, 'warn', message);
    }

    if (cfg.metadata?.driver && ['rawmongo', 'mongo'].includes(String(cfg.metadata.driver).toLowerCase()) && !cfg.metadata.client) {
      cfg.metadata.client = safeResolve(app, 'rawmongo') || safeResolve(app, 'mongo') || safeResolve(app, 'db') || safeResolve(app, 'database');
    }

    return cfg;
  }

  _normalizeMounts(cfg, logger) {
    const out = {};
    const rootPath = this.app?.rootPath || process.cwd();

    for (const [rawName, rawMount] of Object.entries(cfg.mounts || {})) {
      const name = normalizeMountName(rawName);
      if (!name || rawMount === false || rawMount?.enabled === false) continue;
            /*
       * Detect framework configuration sections accidentally nested under
       * filesystem.mounts.
       *
       * A legitimate mount may still use one of these names when it explicitly
       * declares a driver or type.
       */
      if (
        RESERVED_FILESYSTEM_SECTIONS.has(name) &&
        !rawMount?.driver &&
        !rawMount?.type
      ) {
        const message =
          `[RNFS] Filesystem configuration section '${name}' was placed inside ` +
          `filesystem.mounts. Move it to filesystem.${name}.`;

        if (cfg.strictConfig === true || cfg.failFast !== false) {
          throw new Error(message);
        }

        loggerCall(logger, 'warn', `${message} Section ignored.`);
        continue;
      }

      const mount = { ...(rawMount || {}) };
      mount.name = name;
      mount.driver = normalizeDriver(mount.driver || mount.type || 'local');
      mount.scheme = mount.scheme || defaultSchemeForDriver(mount.driver);

      if ((mount.driver === 'local' || mount.driver === 'file') && mount.root) {
        mount.root = path.isAbsolute(String(mount.root)) ? String(mount.root) : path.resolve(rootPath, String(mount.root));
      }

      if (!mount.credentials && (mount.accessKeyId || mount.secretAccessKey || mount.sessionToken)) {
        mount.credentials = {
          accessKeyId: mount.accessKeyId,
          secretAccessKey: mount.secretAccessKey,
          sessionToken: mount.sessionToken,
        };
      }

      if (mount.privateKey) mount.privateKey = normalizePrivateKey(mount.privateKey);
      if (mount.credentials?.privateKey) mount.credentials.privateKey = normalizePrivateKey(mount.credentials.privateKey);

      if (mount.maxBytes !== undefined) mount.maxBytes = parseBytes(mount.maxBytes, 0);

      const missing = missingRequiredFields(name, mount, cfg.default);
      const required = mount.required === true || name === cfg.default || cfg.strictConfig === true;

      if (missing.length > 0) {
        const message = `[RNFS] Mount '${name}' (${mount.driver}) is missing: ${missing.join(', ')}`;
        if (required || cfg.autoDisableIncompleteMounts === false) {
          if (cfg.failFast !== false) throw new Error(message);
          loggerCall(logger, 'warn', message);
        } else {
          loggerCall(logger, 'warn', `${message}. Mount disabled until configured.`);
          continue;
        }
      }

      out[name] = mount;
    }

    return out;
  }

  _resolveKeyResolver(cfg) {
    if (typeof cfg.keyResolver === 'function') return cfg.keyResolver;
    if (typeof cfg.encryption?.keyResolver === 'function') return cfg.encryption.keyResolver;

    const bound = safeResolve(this.app, 'fs.keyResolver') || safeResolve(this.app, 'keyResolver');
    if (typeof bound === 'function') return bound;
    if (bound && typeof bound.resolve === 'function') return (ctx) => bound.resolve(ctx);

    const rawKey = envString('FS_ENCRYPTION_KEY');
    const rawKeyId = envString('FS_ENCRYPTION_KEY_ID', 'env');
    if (!rawKey) return null;

    let key;
    if (/^[a-f0-9]{64}$/i.test(rawKey)) key = Buffer.from(rawKey, 'hex');
    else key = Buffer.from(rawKey, 'base64');

    if (key.length !== 32) {
      const msg = '[RNFS] FS_ENCRYPTION_KEY must decode to exactly 32 bytes for AES-256-GCM.';
      if (cfg.failFast !== false) throw new Error(msg);
      loggerCall(this._logger(), 'warn', msg);
      return null;
    }

    return () => ({ key, keyId: rawKeyId });
  }

  async _probeMount(name, mount, cfg) {
    const probeUri = cfg.health?.probeUris?.[name] || mount.config?.probeUri || mount.config?.healthUri;
    if (probeUri && typeof this._fs?.exists === 'function') await this._fs.exists(probeUri);
    else if (typeof mount.driver?.healthCheck === 'function') await mount.driver.healthCheck({ name, mount });
  }

  _bindFsEvents() {
    if (this._boundEvents || !this._fs) return;
    this._boundEvents = true;

    if (typeof this._fs.on === 'function') {
      this._fs.on('error', (error) => {
        loggerCall(this._logger(), 'error', '[RNFS] Runtime error', error);
        this._dispatch('fs:error', { error }).catch(() => {});
      });
    }
  }

  _startHealthHeartbeat() {
    const cfg = this.config();
    const interval = Number(cfg.health?.heartbeatMs || 0);
    if (!interval || interval < 1_000 || this._healthTimer) return;

    this._healthTimer = setInterval(async () => {
      if (this._healthRunning) return;
      this._healthRunning = true;
      try {
        const health = await this.health({ probe: cfg.health?.probe === true });
        if (health.status !== 'ok') loggerCall(this._logger(), 'warn', '[RNFS] Health degraded', redact(health));
        await this._dispatch('fs:health', health);
      } catch (error) {
        loggerCall(this._logger(), 'error', '[RNFS] Health check failed', error);
      } finally {
        this._healthRunning = false;
      }
    }, interval);

    this._healthTimer.unref?.();
  }

  _stopHealthHeartbeat() {
    if (this._healthTimer) clearInterval(this._healthTimer);
    this._healthTimer = null;
    this._healthRunning = false;
  }

  async _dispatch(event, payload = {}) {
    const events = safeResolve(this.app, 'events');
    const data = { ...payload, provider: 'RNFSServiceProvider' };

    try {
      if (events && typeof events.dispatch === 'function') return await events.dispatch(event, data);
      if (events && typeof events.emit === 'function') return events.emit(event, data);
    } catch (error) {
      loggerCall(this._logger(), 'debug', `[RNFS] Event dispatch failed for ${event}`, error);
    }
  }

  _logger() {
    return safeResolve(this.app, 'log') || safeResolve(this.app, 'logger') || console;
  }

  _serializeError(error) {
    if (!error) return null;
    return {
      name: error.name || 'Error',
      message: error.message || String(error),
      code: error.code || undefined,
      status: error.status || undefined,
      retryable: error.retryable === true,
    };
  }

  _withTimeout(promise, timeoutMs, label) {
    const ms = Number(timeoutMs || 0);
    if (!ms || ms < 1) return promise;

    let timer;
    return Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new TimeoutError(`${label} timed out after ${ms}ms`)), ms);
        timer.unref?.();
      }),
    ]).finally(() => clearTimeout(timer));
  }
}

export default RNFSServiceProvider;
```

**Action**: Replace it with:

**Payload**:

```js
'use strict';

// Foundation compatibility entrypoint. The implementation lives in the RNFS
// module so standalone and framework imports cannot drift again.
export {
  RNFSServiceProvider,
  RNFSServiceProvider as default,
  RawNodeStorageManager,
  RawNodeStorageDisk,
  RawNodeTenantStorageManager,
} from '#fs/RNFSServiceProvider.js';
```

## Change 49: `src/foundation/providers/FileSystemServiceProvider.js`

**File**: `src/foundation/providers/FileSystemServiceProvider.js`

**Anchor**: Locate this exact line or block:

```js
'use strict';

export { RNFSServiceProvider as FileSystemServiceProvider, default } from '#fs/RNFSServiceProvider.js';
```

**Action**: Replace it with:

**Payload**:

```js
'use strict';

export {
  RNFSServiceProvider as FileSystemServiceProvider,
  RNFSServiceProvider as default,
  RawNodeStorageManager,
  RawNodeStorageDisk,
  RawNodeTenantStorageManager,
} from '#fs/RNFSServiceProvider.js';
```

## Change 50: `src/support/Facades/Storage.js`

**File**: `src/support/Facades/Storage.js`

**Anchor**: Locate this exact line or block:

```js
'use strict';

import { Facade, createFacade } from '../Facade.js';

class StorageFacade extends Facade {
  static getAccessor() {
    return 'fs';
  }
}

export const Storage = createFacade(StorageFacade);
export default Storage;
```

**Action**: Replace it with:

**Payload**:

```js
'use strict';

import { Facade, createFacade } from '../Facade.js';

class StorageFacade extends Facade {
  static getAccessor() {
    return 'storage';
  }
}

export const Storage = createFacade(StorageFacade);
export default Storage;
```

## Change 51: `config/filesystem.js`

**File**: `config/filesystem.js`

**Anchor**: Locate this exact line or block:

```js
'use strict';

const enabled = (name) => {
  const value = process.env[name];
  if (value === undefined || value === null || value === '') return false;
  return !['0', 'false', 'no', 'off', 'disabled'].includes(String(value).trim().toLowerCase());
};

export const links = {
  storage: {
    enabled: process.env.FS_LINK_STORAGE_ENABLED !== 'false',

    // Source directory where uploads are written by RNFS public disk:
    //   public://public/products/image.jpg -> ./public/storage/products/image.jpg
    source: process.env.FS_LINK_STORAGE_SOURCE || process.env.FS_PUBLIC_ROOT || 'public/storage',

    // Browser-facing assets mount:
    //   ./public/assets/images/products/image.jpg -> /assets/images/products/image.jpg
    target: process.env.FS_LINK_STORAGE_TARGET || 'public/assets/images',
    url: process.env.FS_LINK_STORAGE_URL || '/assets/images',

    // symlink is fastest and zero-copy. copy fallback handles locked-down hosts.
    strategy: process.env.FS_LINK_STRATEGY || 'symlink',
    relative: process.env.FS_LINK_RELATIVE !== 'false',
    copyOnUnsupported: process.env.FS_LINK_COPY_ON_UNSUPPORTED !== 'false',
    createSource: process.env.FS_LINK_CREATE_SOURCE !== 'false',
    required: true,
  },
};

export default {
  enabled: process.env.FS_ENABLED !== 'false',
  default: process.env.FS_DEFAULT_DISK || process.env.FILESYSTEM_DISK || 'local',

  failFast: process.env.FS_FAIL_FAST
    ? !['0', 'false', 'no', 'off'].includes(process.env.FS_FAIL_FAST.toLowerCase())
    : process.env.APP_ENV === 'production' || process.env.NODE_ENV === 'production',

  strictConfig: process.env.FS_STRICT_CONFIG === 'true',
  autoDisableIncompleteMounts: process.env.FS_AUTO_DISABLE_INCOMPLETE_MOUNTS !== 'false',
  bootTimeoutMs: Number(process.env.FS_BOOT_TIMEOUT_MS || 15_000),
  closeTimeoutMs: Number(process.env.FS_CLOSE_TIMEOUT_MS || 10_000),

  audit: {
    enabled: process.env.FS_AUDIT !== 'false',
    dir: process.env.FS_AUDIT_DIR || './storage/logs/rnfs',
  },

  limits: {
    maxBytes: process.env.FS_MAX_BYTES || 0,
  },

  encryption: {
    enabled: process.env.FS_ENCRYPTION === 'true',
    // Preferred production key path:
    // bind `fs.keyResolver` in a secret provider or set FS_ENCRYPTION_KEY to 32 bytes base64/hex.
  },

  health: {
    enabled: true,
    probe: process.env.FS_HEALTH_PROBE === 'true',
    timeoutMs: Number(process.env.FS_HEALTH_TIMEOUT_MS || 1_000),
    heartbeatMs: Number(process.env.FS_HEALTH_HEARTBEAT_MS || 0),
    probeUris: {
      // local: 'local://local/.rnfs-healthcheck',
    },
  },

  metrics: {
    enabled: process.env.FS_METRICS !== 'false',
    prefix: process.env.FS_METRICS_PREFIX || 'rawnode_fs',
    historyLimit: Number(process.env.FS_METRICS_HISTORY || 2048),
  },

  tenancy: {
    enabled: true,
    prefix: process.env.FS_TENANT_PREFIX || 'tenants',
  },

  policies: {
    defaultEffect: process.env.FS_POLICY_DEFAULT || 'allow',
    roles: {
      admin: { allow: [{ actions: ['*'], resources: ['*'] }] },
    },
    rules: [],
  },

  metadata: {
    driver: process.env.FS_METADATA_DRIVER || 'memory',
    database: process.env.FS_METADATA_DATABASE || 'rawnode',
    collection: process.env.FS_METADATA_COLLECTION || 'rnfs_objects',
  },

    links,

  mounts: {

 

    local: {
      driver: 'local',
      root: process.env.FS_LOCAL_ROOT || './storage/app',
      fsync: process.env.FS_LOCAL_FSYNC !== 'false',
      followSymlinks: false,
      required: true,
    },

    // Private application objects. This mount sits outside the public web root
    // and must only be read through authorized controller routes.
    private: {
      driver: 'local',
      root: process.env.FS_PRIVATE_ROOT || './storage/app/private',
      fsync: process.env.FS_PRIVATE_FSYNC !== 'false',
      followSymlinks: false,
      visibility: 'private',
      required: true,
    },

    public: {
      driver: 'local',
      root: process.env.FS_PUBLIC_ROOT || './public/storage',
      fsync: process.env.FS_PUBLIC_FSYNC !== 'false',
      followSymlinks: false,
      visibility: 'public',
    },

    memory: {
      driver: 'memory',
      maxBytes: process.env.FS_MEMORY_MAX_BYTES || '32mb',
    },

    s3: {
      enabled: enabled('AWS_BUCKET'),
      driver: 's3',
      bucket: process.env.AWS_BUCKET,
      region: process.env.AWS_REGION || 'us-east-1',
      credentials: {
        accessKeyId: process.env.AWS_ACCESS_KEY_ID,
        secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
        sessionToken: process.env.AWS_SESSION_TOKEN,
      },
    },

    spaces: {
      enabled: enabled('DO_SPACES_BUCKET'),
      driver: 'spaces',
      bucket: process.env.DO_SPACES_BUCKET,
      region: process.env.DO_SPACES_REGION || 'nyc3',
      accessKeyId: process.env.DO_SPACES_KEY,
      secretAccessKey: process.env.DO_SPACES_SECRET,
    },

    r2: {
      enabled: enabled('R2_BUCKET'),
      driver: 'r2',
      bucket: process.env.R2_BUCKET,
      accountId: process.env.R2_ACCOUNT_ID,
      accessKeyId: process.env.R2_ACCESS_KEY_ID,
      secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
    },

    google: {
      enabled: enabled('GCS_BUCKET'),
      driver: 'google',
      bucket: process.env.GCS_BUCKET,
      clientEmail: process.env.GCS_CLIENT_EMAIL,
      privateKey: process.env.GCS_PRIVATE_KEY,
    },

    azure: {
      enabled: enabled('AZURE_STORAGE_CONTAINER'),
      driver: 'azure',
      account: process.env.AZURE_STORAGE_ACCOUNT,
      container: process.env.AZURE_STORAGE_CONTAINER,
      accountKey: process.env.AZURE_STORAGE_ACCOUNT_KEY,
    },

    minio: {
      enabled: enabled('MINIO_BUCKET'),
      driver: 'minio',
      bucket: process.env.MINIO_BUCKET,
      endpoint: process.env.MINIO_ENDPOINT || 'http://127.0.0.1:9000',
      accessKeyId: process.env.MINIO_ACCESS_KEY,
      secretAccessKey: process.env.MINIO_SECRET_KEY,
    },

    webdav: {
      enabled: enabled('WEBDAV_URL'),
      driver: 'webdav',
      baseUrl: process.env.WEBDAV_URL,
      username: process.env.WEBDAV_USERNAME,
      password: process.env.WEBDAV_PASSWORD,
    },
  },

  
};
```

**Action**: Replace it with:

**Payload**:

```js
'use strict';

const TRUE = new Set(['1', 'true', 'yes', 'y', 'on', 'enabled']);
const FALSE = new Set(['0', 'false', 'no', 'n', 'off', 'disabled']);
const production = ['production', 'prod'].includes(String(process.env.APP_ENV || process.env.NODE_ENV || '').toLowerCase());

function bool(name, fallback = false) {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  const normalized = String(value).trim().toLowerCase();
  if (TRUE.has(normalized)) return true;
  if (FALSE.has(normalized)) return false;
  return fallback;
}

function int(name, fallback, minimum = 0) {
  const value = Number(process.env[name]);
  return Number.isSafeInteger(value) && value >= minimum ? value : fallback;
}

function csv(name, fallback = []) {
  const value = process.env[name];
  return value == null || value === ''
    ? [...fallback]
    : String(value).split(',').map((entry) => entry.trim()).filter(Boolean);
}

const enabled = (name) => {
  const value = process.env[name];
  if (value === undefined || value === null || value === '') return false;
  return !FALSE.has(String(value).trim().toLowerCase());
};

export const links = {
  storage: {
    enabled: process.env.FS_LINK_STORAGE_ENABLED !== 'false',

    // Source directory where uploads are written by RNFS public disk:
    //   public://public/products/image.jpg -> ./public/storage/products/image.jpg
    source: process.env.FS_LINK_STORAGE_SOURCE || process.env.FS_PUBLIC_ROOT || 'public/storage',

    // Browser-facing assets mount:
    //   ./public/assets/images/products/image.jpg -> /assets/images/products/image.jpg
    target: process.env.FS_LINK_STORAGE_TARGET || 'public/assets/images',
    url: process.env.FS_LINK_STORAGE_URL || '/assets/images',

    // Symlinks are zero-copy. The explicit copy fallback supports hosts where
    // symlink creation is denied. The link command validates both paths first.
    strategy: process.env.FS_LINK_STRATEGY || 'symlink',
    relative: process.env.FS_LINK_RELATIVE !== 'false',
    copyOnUnsupported: process.env.FS_LINK_COPY_ON_UNSUPPORTED !== 'false',
    createSource: process.env.FS_LINK_CREATE_SOURCE !== 'false',
    required: true,
  },
};

export default {
  enabled: process.env.FS_ENABLED !== 'false',
  default: process.env.FS_DEFAULT_DISK || process.env.FILESYSTEM_DISK || 'local',
  compatibility: {
    profile: process.env.FS_PROFILE || (production ? 'production' : 'compat'),
  },

  failFast: process.env.FS_FAIL_FAST
    ? bool('FS_FAIL_FAST', production)
    : production,
  strictConfig: bool('FS_STRICT_CONFIG', false),
  autoDisableIncompleteMounts: bool('FS_AUTO_DISABLE_INCOMPLETE_MOUNTS', true),
  bootTimeoutMs: int('FS_BOOT_TIMEOUT_MS', 15_000, 1),
  closeTimeoutMs: int('FS_CLOSE_TIMEOUT_MS', 10_000, 1),

  execution: {
    maxConcurrent: int('FS_MAX_CONCURRENT', 64, 1),
    maxQueued: int('FS_MAX_QUEUED', 2_048, 0),
    maxInFlightBytes: process.env.FS_MAX_INFLIGHT_BYTES || '512mb',
    maxQueuedBytes: process.env.FS_MAX_QUEUED_BYTES || '2gb',
    defaultTimeoutMs: int('FS_OPERATION_TIMEOUT_MS', 30_000, 0),
    historyLimit: int('FS_OPERATION_HISTORY', 2_048, 0),
    closeTimeoutMs: int('FS_EXECUTOR_CLOSE_TIMEOUT_MS', 10_000, 1),
  },

  audit: {
    enabled: process.env.FS_AUDIT !== 'false',
    dir: process.env.FS_AUDIT_DIR || './storage/logs/rnfs',
    maxQueued: int('FS_AUDIT_MAX_QUEUED', 4_096, 1),
    maxQueuedBytes: process.env.FS_AUDIT_MAX_QUEUED_BYTES || '16mb',
    maxEventBytes: process.env.FS_AUDIT_MAX_EVENT_BYTES || '64kb',
    overflow: process.env.FS_AUDIT_OVERFLOW || (production ? 'reject' : 'drop-oldest'),
    fsync: bool('FS_AUDIT_FSYNC', production),
    failurePolicy: process.env.FS_AUDIT_FAILURE_POLICY || (production ? 'error' : 'log'),
  },

  limits: {
    maxBytes: process.env.FS_MAX_BYTES || 0,
    maxPathBytes: int('FS_MAX_PATH_BYTES', 4_096, 1),
    maxPathDepth: int('FS_MAX_PATH_DEPTH', 256, 1),
    maxSegmentBytes: int('FS_MAX_SEGMENT_BYTES', 255, 1),
    maxListItems: int('FS_MAX_LIST_ITEMS', 1_000, 1),
    maxListScan: int('FS_MAX_LIST_SCAN', 100_000, 1),
  },

  network: {
    allowHttp: bool('FS_NETWORK_ALLOW_HTTP', !production),
    allowPrivateNetworks: bool('FS_NETWORK_ALLOW_PRIVATE', !production),
    allowedHosts: csv('FS_NETWORK_ALLOWED_HOSTS'),
    deniedHosts: csv('FS_NETWORK_DENIED_HOSTS'),
    maxRedirects: int('FS_NETWORK_MAX_REDIRECTS', 0, 0),
    maxResponseBytes: process.env.FS_NETWORK_MAX_RESPONSE_BYTES || '8mb',
    connectTimeoutMs: int('FS_NETWORK_CONNECT_TIMEOUT_MS', 5_000, 1),
    headersTimeoutMs: int('FS_NETWORK_HEADERS_TIMEOUT_MS', 10_000, 1),
    bodyTimeoutMs: int('FS_NETWORK_BODY_TIMEOUT_MS', 30_000, 1),
    retries: int('FS_NETWORK_RETRIES', 2, 0),
  },

  encryption: {
    enabled: process.env.FS_ENCRYPTION === 'true',
    formatVersion: 1,
    // Preferred production key path:
    // bind `fs.keyResolver` in a secret provider or set FS_ENCRYPTION_KEY to
    // exactly 32 bytes encoded as base64 or 64 hexadecimal characters.
  },

  integrity: {
    algorithm: 'sha256',
    verifyOnRead: bool('FS_VERIFY_ON_READ', false),
  },

  reconciliation: {
    maxRecords: int('FS_RECONCILIATION_MAX_RECORDS', 10_000, 1),
  },

  health: {
    enabled: true,
    probe: process.env.FS_HEALTH_PROBE === 'true',
    timeoutMs: int('FS_HEALTH_TIMEOUT_MS', 1_000, 1),
    heartbeatMs: int('FS_HEALTH_HEARTBEAT_MS', 0, 0),
    probeUris: {
      // local: 'local://local/.rnfs-healthcheck',
    },
  },

  metrics: {
    enabled: process.env.FS_METRICS !== 'false',
    prefix: process.env.FS_METRICS_PREFIX || 'rawnode_fs',
    historyLimit: int('FS_METRICS_HISTORY', 2_048, 0),
    maxSeries: int('FS_METRICS_MAX_SERIES', 4_096, 1),
  },

  tenancy: {
    enabled: true,
    prefix: process.env.FS_TENANT_PREFIX || 'tenants',
    // `legacy` preserves the historical path exactly. `hashed` prevents two
    // distinct tenant identifiers from collapsing to the same sanitized path.
    pathStrategy: process.env.FS_TENANT_PATH_STRATEGY || (production ? 'hashed' : 'legacy'),
  },

  policies: {
    defaultEffect: process.env.FS_POLICY_DEFAULT || (production ? 'deny' : 'allow'),
    roles: {
      admin: { allow: [{ actions: ['*'], resources: ['*'] }] },
    },
    rules: [],
  },

  metadata: {
    driver: process.env.FS_METADATA_DRIVER || 'memory',
    database: process.env.FS_METADATA_DATABASE || 'rawnode',
    collection: process.env.FS_METADATA_COLLECTION || 'rnfs_objects',
    maxRecords: int('FS_METADATA_MAX_RECORDS', 100_000, 1),
    maxScan: int('FS_METADATA_MAX_SCAN', 100_000, 1),
    maxSearchLimit: int('FS_METADATA_MAX_SEARCH_LIMIT', 1_000, 1),
    maxRecordBytes: process.env.FS_METADATA_MAX_RECORD_BYTES || '256kb',
  },

  links,

  mounts: {
    local: {
      driver: 'local',
      root: process.env.FS_LOCAL_ROOT || './storage/app',
      fsync: process.env.FS_LOCAL_FSYNC !== 'false',
      followSymlinks: false,
      required: true,
    },

    // Private application objects. This mount sits outside the public web root
    // and must only be read through authorized controller routes.
    private: {
      driver: 'local',
      root: process.env.FS_PRIVATE_ROOT || './storage/app/private',
      fsync: process.env.FS_PRIVATE_FSYNC !== 'false',
      followSymlinks: false,
      visibility: 'private',
      required: true,
    },

    public: {
      driver: 'local',
      root: process.env.FS_PUBLIC_ROOT || './public/storage',
      fsync: process.env.FS_PUBLIC_FSYNC !== 'false',
      followSymlinks: false,
      visibility: 'public',
    },

    memory: {
      driver: 'memory',
      maxBytes: process.env.FS_MEMORY_MAX_BYTES || '32mb',
    },

    s3: {
      enabled: enabled('AWS_BUCKET'),
      driver: 's3',
      bucket: process.env.AWS_BUCKET,
      region: process.env.AWS_REGION || 'us-east-1',
      credentials: {
        accessKeyId: process.env.AWS_ACCESS_KEY_ID,
        secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
        sessionToken: process.env.AWS_SESSION_TOKEN,
      },
    },

    spaces: {
      enabled: enabled('DO_SPACES_BUCKET'),
      driver: 'spaces',
      bucket: process.env.DO_SPACES_BUCKET,
      region: process.env.DO_SPACES_REGION || 'nyc3',
      accessKeyId: process.env.DO_SPACES_KEY,
      secretAccessKey: process.env.DO_SPACES_SECRET,
    },

    r2: {
      enabled: enabled('R2_BUCKET'),
      driver: 'r2',
      bucket: process.env.R2_BUCKET,
      accountId: process.env.R2_ACCOUNT_ID,
      accessKeyId: process.env.R2_ACCESS_KEY_ID,
      secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
    },

    google: {
      enabled: enabled('GCS_BUCKET'),
      driver: 'google',
      bucket: process.env.GCS_BUCKET,
      clientEmail: process.env.GCS_CLIENT_EMAIL,
      privateKey: process.env.GCS_PRIVATE_KEY,
    },

    azure: {
      enabled: enabled('AZURE_STORAGE_CONTAINER'),
      driver: 'azure',
      account: process.env.AZURE_STORAGE_ACCOUNT,
      container: process.env.AZURE_STORAGE_CONTAINER,
      accountKey: process.env.AZURE_STORAGE_ACCOUNT_KEY,
    },

    minio: {
      enabled: enabled('MINIO_BUCKET'),
      driver: 'minio',
      bucket: process.env.MINIO_BUCKET,
      endpoint: process.env.MINIO_ENDPOINT || 'http://127.0.0.1:9000',
      accessKeyId: process.env.MINIO_ACCESS_KEY,
      secretAccessKey: process.env.MINIO_SECRET_KEY,
      network: {
        allowHttp: true,
        allowPrivateNetworks: true,
        allowedHosts: ['127.0.0.1', 'localhost'],
      },
    },

    webdav: {
      enabled: enabled('WEBDAV_URL'),
      driver: 'webdav',
      baseUrl: process.env.WEBDAV_URL,
      username: process.env.WEBDAV_USERNAME,
      password: process.env.WEBDAV_PASSWORD,
    },
  },
};
```

## Change 52: `src/fs/config/filesystem.js`

**File**: `src/fs/config/filesystem.js`

**Anchor**: Locate this exact line or block:

```js
'use strict';

export default {
  default: 'local',

  audit: {
    enabled: process.env.FS_AUDIT !== 'false',
    dir: process.env.FS_AUDIT_DIR || './storage/logs/rnfs',
  },

  limits: {
    maxBytes: Number(process.env.FS_MAX_BYTES || 0),
  },

  encryption: {
    enabled: process.env.FS_ENCRYPTION === 'true',
  },

  policies: {
    defaultEffect: 'allow',
    roles: {
      admin: { allow: [{ actions: ['*'], resources: ['*'] }] },
    },
    rules: [],
  },

  metadata: {
    driver: process.env.FS_METADATA_DRIVER || 'memory',
    collection: process.env.FS_METADATA_COLLECTION || 'rnfs_objects',
  },

  mounts: {
    local: {
      driver: 'local',
      root: process.env.FS_LOCAL_ROOT || './storage/app',
      fsync: process.env.FS_LOCAL_FSYNC !== 'false',
      followSymlinks: false,
    },

    // s3: {
    //   driver: 's3',
    //   bucket: process.env.AWS_BUCKET,
    //   region: process.env.AWS_REGION || 'us-east-1',
    //   credentials: {
    //     accessKeyId: process.env.AWS_ACCESS_KEY_ID,
    //     secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
    //     sessionToken: process.env.AWS_SESSION_TOKEN,
    //   },
    // },
  },
};

/*
Additional enterprise driver examples:

mounts: {
  spaces: {
    driver: 'spaces',
    bucket: process.env.DO_SPACES_BUCKET,
    region: process.env.DO_SPACES_REGION || 'nyc3',
    accessKeyId: process.env.DO_SPACES_KEY,
    secretAccessKey: process.env.DO_SPACES_SECRET,
  },

  r2: {
    driver: 'r2',
    bucket: process.env.R2_BUCKET,
    accountId: process.env.R2_ACCOUNT_ID,
    accessKeyId: process.env.R2_ACCESS_KEY_ID,
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
  },

  wasabi: {
    driver: 'wasabi',
    bucket: process.env.WASABI_BUCKET,
    region: process.env.WASABI_REGION || 'us-east-1',
    accessKeyId: process.env.WASABI_ACCESS_KEY_ID,
    secretAccessKey: process.env.WASABI_SECRET_ACCESS_KEY,
  },

  b2: {
    driver: 'backblaze-b2',
    bucket: process.env.B2_BUCKET,
    region: process.env.B2_REGION,
    accessKeyId: process.env.B2_KEY_ID,
    secretAccessKey: process.env.B2_APPLICATION_KEY,
  },

  minio: {
    driver: 'minio',
    bucket: process.env.MINIO_BUCKET,
    endpoint: process.env.MINIO_ENDPOINT || 'http://127.0.0.1:9000',
    accessKeyId: process.env.MINIO_ACCESS_KEY,
    secretAccessKey: process.env.MINIO_SECRET_KEY,
  },

  google: {
    driver: 'google',
    bucket: process.env.GCS_BUCKET,
    clientEmail: process.env.GCS_CLIENT_EMAIL,
    privateKey: process.env.GCS_PRIVATE_KEY,
  },

  memory: {
    driver: 'memory',
    maxBytes: 32 * 1024 * 1024,
  },

  cdn: {
    driver: 'cdn',
    baseUrl: process.env.CDN_BASE_URL,
  },
}
*/
```

**Action**: Replace it with:

**Payload**:

```js
'use strict';

const TRUE = new Set(['1', 'true', 'yes', 'y', 'on', 'enabled']);
const FALSE = new Set(['0', 'false', 'no', 'n', 'off', 'disabled']);
const production = ['production', 'prod'].includes(String(process.env.APP_ENV || process.env.NODE_ENV || '').toLowerCase());

function bool(name, fallback = false) {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  const normalized = String(value).trim().toLowerCase();
  if (TRUE.has(normalized)) return true;
  if (FALSE.has(normalized)) return false;
  return fallback;
}

function int(name, fallback, minimum = 0) {
  const value = Number(process.env[name]);
  return Number.isSafeInteger(value) && value >= minimum ? value : fallback;
}

function csv(name, fallback = []) {
  const value = process.env[name];
  return value == null || value === ''
    ? [...fallback]
    : String(value).split(',').map((entry) => entry.trim()).filter(Boolean);
}

const enabled = (name) => {
  const value = process.env[name];
  if (value === undefined || value === null || value === '') return false;
  return !FALSE.has(String(value).trim().toLowerCase());
};

export const links = {
  storage: {
    enabled: process.env.FS_LINK_STORAGE_ENABLED !== 'false',

    // Source directory where uploads are written by RNFS public disk:
    //   public://public/products/image.jpg -> ./public/storage/products/image.jpg
    source: process.env.FS_LINK_STORAGE_SOURCE || process.env.FS_PUBLIC_ROOT || 'public/storage',

    // Browser-facing assets mount:
    //   ./public/assets/images/products/image.jpg -> /assets/images/products/image.jpg
    target: process.env.FS_LINK_STORAGE_TARGET || 'public/assets/images',
    url: process.env.FS_LINK_STORAGE_URL || '/assets/images',

    // Symlinks are zero-copy. The explicit copy fallback supports hosts where
    // symlink creation is denied. The link command validates both paths first.
    strategy: process.env.FS_LINK_STRATEGY || 'symlink',
    relative: process.env.FS_LINK_RELATIVE !== 'false',
    copyOnUnsupported: process.env.FS_LINK_COPY_ON_UNSUPPORTED !== 'false',
    createSource: process.env.FS_LINK_CREATE_SOURCE !== 'false',
    required: true,
  },
};

export default {
  enabled: process.env.FS_ENABLED !== 'false',
  default: process.env.FS_DEFAULT_DISK || process.env.FILESYSTEM_DISK || 'local',
  compatibility: {
    profile: process.env.FS_PROFILE || (production ? 'production' : 'compat'),
  },

  failFast: process.env.FS_FAIL_FAST
    ? bool('FS_FAIL_FAST', production)
    : production,
  strictConfig: bool('FS_STRICT_CONFIG', false),
  autoDisableIncompleteMounts: bool('FS_AUTO_DISABLE_INCOMPLETE_MOUNTS', true),
  bootTimeoutMs: int('FS_BOOT_TIMEOUT_MS', 15_000, 1),
  closeTimeoutMs: int('FS_CLOSE_TIMEOUT_MS', 10_000, 1),

  execution: {
    maxConcurrent: int('FS_MAX_CONCURRENT', 64, 1),
    maxQueued: int('FS_MAX_QUEUED', 2_048, 0),
    maxInFlightBytes: process.env.FS_MAX_INFLIGHT_BYTES || '512mb',
    maxQueuedBytes: process.env.FS_MAX_QUEUED_BYTES || '2gb',
    defaultTimeoutMs: int('FS_OPERATION_TIMEOUT_MS', 30_000, 0),
    historyLimit: int('FS_OPERATION_HISTORY', 2_048, 0),
    closeTimeoutMs: int('FS_EXECUTOR_CLOSE_TIMEOUT_MS', 10_000, 1),
  },

  audit: {
    enabled: process.env.FS_AUDIT !== 'false',
    dir: process.env.FS_AUDIT_DIR || './storage/logs/rnfs',
    maxQueued: int('FS_AUDIT_MAX_QUEUED', 4_096, 1),
    maxQueuedBytes: process.env.FS_AUDIT_MAX_QUEUED_BYTES || '16mb',
    maxEventBytes: process.env.FS_AUDIT_MAX_EVENT_BYTES || '64kb',
    overflow: process.env.FS_AUDIT_OVERFLOW || (production ? 'reject' : 'drop-oldest'),
    fsync: bool('FS_AUDIT_FSYNC', production),
    failurePolicy: process.env.FS_AUDIT_FAILURE_POLICY || (production ? 'error' : 'log'),
  },

  limits: {
    maxBytes: process.env.FS_MAX_BYTES || 0,
    maxPathBytes: int('FS_MAX_PATH_BYTES', 4_096, 1),
    maxPathDepth: int('FS_MAX_PATH_DEPTH', 256, 1),
    maxSegmentBytes: int('FS_MAX_SEGMENT_BYTES', 255, 1),
    maxListItems: int('FS_MAX_LIST_ITEMS', 1_000, 1),
    maxListScan: int('FS_MAX_LIST_SCAN', 100_000, 1),
  },

  network: {
    allowHttp: bool('FS_NETWORK_ALLOW_HTTP', !production),
    allowPrivateNetworks: bool('FS_NETWORK_ALLOW_PRIVATE', !production),
    allowedHosts: csv('FS_NETWORK_ALLOWED_HOSTS'),
    deniedHosts: csv('FS_NETWORK_DENIED_HOSTS'),
    maxRedirects: int('FS_NETWORK_MAX_REDIRECTS', 0, 0),
    maxResponseBytes: process.env.FS_NETWORK_MAX_RESPONSE_BYTES || '8mb',
    connectTimeoutMs: int('FS_NETWORK_CONNECT_TIMEOUT_MS', 5_000, 1),
    headersTimeoutMs: int('FS_NETWORK_HEADERS_TIMEOUT_MS', 10_000, 1),
    bodyTimeoutMs: int('FS_NETWORK_BODY_TIMEOUT_MS', 30_000, 1),
    retries: int('FS_NETWORK_RETRIES', 2, 0),
  },

  encryption: {
    enabled: process.env.FS_ENCRYPTION === 'true',
    formatVersion: 1,
    // Preferred production key path:
    // bind `fs.keyResolver` in a secret provider or set FS_ENCRYPTION_KEY to
    // exactly 32 bytes encoded as base64 or 64 hexadecimal characters.
  },

  integrity: {
    algorithm: 'sha256',
    verifyOnRead: bool('FS_VERIFY_ON_READ', false),
  },

  reconciliation: {
    maxRecords: int('FS_RECONCILIATION_MAX_RECORDS', 10_000, 1),
  },

  health: {
    enabled: true,
    probe: process.env.FS_HEALTH_PROBE === 'true',
    timeoutMs: int('FS_HEALTH_TIMEOUT_MS', 1_000, 1),
    heartbeatMs: int('FS_HEALTH_HEARTBEAT_MS', 0, 0),
    probeUris: {
      // local: 'local://local/.rnfs-healthcheck',
    },
  },

  metrics: {
    enabled: process.env.FS_METRICS !== 'false',
    prefix: process.env.FS_METRICS_PREFIX || 'rawnode_fs',
    historyLimit: int('FS_METRICS_HISTORY', 2_048, 0),
    maxSeries: int('FS_METRICS_MAX_SERIES', 4_096, 1),
  },

  tenancy: {
    enabled: true,
    prefix: process.env.FS_TENANT_PREFIX || 'tenants',
    // `legacy` preserves the historical path exactly. `hashed` prevents two
    // distinct tenant identifiers from collapsing to the same sanitized path.
    pathStrategy: process.env.FS_TENANT_PATH_STRATEGY || (production ? 'hashed' : 'legacy'),
  },

  policies: {
    defaultEffect: process.env.FS_POLICY_DEFAULT || (production ? 'deny' : 'allow'),
    roles: {
      admin: { allow: [{ actions: ['*'], resources: ['*'] }] },
    },
    rules: [],
  },

  metadata: {
    driver: process.env.FS_METADATA_DRIVER || 'memory',
    database: process.env.FS_METADATA_DATABASE || 'rawnode',
    collection: process.env.FS_METADATA_COLLECTION || 'rnfs_objects',
    maxRecords: int('FS_METADATA_MAX_RECORDS', 100_000, 1),
    maxScan: int('FS_METADATA_MAX_SCAN', 100_000, 1),
    maxSearchLimit: int('FS_METADATA_MAX_SEARCH_LIMIT', 1_000, 1),
    maxRecordBytes: process.env.FS_METADATA_MAX_RECORD_BYTES || '256kb',
  },

  links,

  mounts: {
    local: {
      driver: 'local',
      root: process.env.FS_LOCAL_ROOT || './storage/app',
      fsync: process.env.FS_LOCAL_FSYNC !== 'false',
      followSymlinks: false,
      required: true,
    },

    // Private application objects. This mount sits outside the public web root
    // and must only be read through authorized controller routes.
    private: {
      driver: 'local',
      root: process.env.FS_PRIVATE_ROOT || './storage/app/private',
      fsync: process.env.FS_PRIVATE_FSYNC !== 'false',
      followSymlinks: false,
      visibility: 'private',
      required: true,
    },

    public: {
      driver: 'local',
      root: process.env.FS_PUBLIC_ROOT || './public/storage',
      fsync: process.env.FS_PUBLIC_FSYNC !== 'false',
      followSymlinks: false,
      visibility: 'public',
    },

    memory: {
      driver: 'memory',
      maxBytes: process.env.FS_MEMORY_MAX_BYTES || '32mb',
    },

    s3: {
      enabled: enabled('AWS_BUCKET'),
      driver: 's3',
      bucket: process.env.AWS_BUCKET,
      region: process.env.AWS_REGION || 'us-east-1',
      credentials: {
        accessKeyId: process.env.AWS_ACCESS_KEY_ID,
        secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
        sessionToken: process.env.AWS_SESSION_TOKEN,
      },
    },

    spaces: {
      enabled: enabled('DO_SPACES_BUCKET'),
      driver: 'spaces',
      bucket: process.env.DO_SPACES_BUCKET,
      region: process.env.DO_SPACES_REGION || 'nyc3',
      accessKeyId: process.env.DO_SPACES_KEY,
      secretAccessKey: process.env.DO_SPACES_SECRET,
    },

    r2: {
      enabled: enabled('R2_BUCKET'),
      driver: 'r2',
      bucket: process.env.R2_BUCKET,
      accountId: process.env.R2_ACCOUNT_ID,
      accessKeyId: process.env.R2_ACCESS_KEY_ID,
      secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
    },

    google: {
      enabled: enabled('GCS_BUCKET'),
      driver: 'google',
      bucket: process.env.GCS_BUCKET,
      clientEmail: process.env.GCS_CLIENT_EMAIL,
      privateKey: process.env.GCS_PRIVATE_KEY,
    },

    azure: {
      enabled: enabled('AZURE_STORAGE_CONTAINER'),
      driver: 'azure',
      account: process.env.AZURE_STORAGE_ACCOUNT,
      container: process.env.AZURE_STORAGE_CONTAINER,
      accountKey: process.env.AZURE_STORAGE_ACCOUNT_KEY,
    },

    minio: {
      enabled: enabled('MINIO_BUCKET'),
      driver: 'minio',
      bucket: process.env.MINIO_BUCKET,
      endpoint: process.env.MINIO_ENDPOINT || 'http://127.0.0.1:9000',
      accessKeyId: process.env.MINIO_ACCESS_KEY,
      secretAccessKey: process.env.MINIO_SECRET_KEY,
      network: {
        allowHttp: true,
        allowPrivateNetworks: true,
        allowedHosts: ['127.0.0.1', 'localhost'],
      },
    },

    webdav: {
      enabled: enabled('WEBDAV_URL'),
      driver: 'webdav',
      baseUrl: process.env.WEBDAV_URL,
      username: process.env.WEBDAV_USERNAME,
      password: process.env.WEBDAV_PASSWORD,
    },
  },
};
```

## Change 53: `database/migrations/20260731000000_create_rnfs_enterprise_collections.js`

**File**: `database/migrations/20260731000000_create_rnfs_enterprise_collections.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

const COLLECTIONS = Object.freeze(['rnfs_objects', 'rnfs_reconciliation']);

export default class CreateRNFSEnterpriseCollections {
  constructor(Schema = null) { this.Schema = Schema; }

  async up(context = {}) {
    const Schema = resolveSchema(context, this);
    for (const name of COLLECTIONS) await ensureCollection(Schema, name);

    await Schema.table('rnfs_objects', (collection) => {
      collection.index({ uri: 1 }, { unique: true, name: 'rnfs_objects_uri' });
      collection.index({ inodeId: 1 }, { unique: true, sparse: true, name: 'rnfs_objects_inode' });
      collection.index({ tenantId: 1, mount: 1, path: 1 }, { name: 'rnfs_objects_tenant_mount_path' });
      collection.index({ scheme: 1, mount: 1, path: 1 }, { name: 'rnfs_objects_mount_path' });
      collection.index({ ownerId: 1, updatedAt: -1 }, { sparse: true, name: 'rnfs_objects_owner_updated' });
      collection.index({ tags: 1 }, { sparse: true, name: 'rnfs_objects_tags' });
      collection.index({ status: 1, updatedAt: 1 }, { sparse: true, name: 'rnfs_objects_status_updated' });
      collection.index({ tenantId: 1, metadataRevision: 1 }, { name: 'rnfs_objects_tenant_revision' });
      collection.index({ deletedAt: 1 }, { sparse: true, name: 'rnfs_objects_deleted' });
    }, { failFast: true });

    await Schema.table('rnfs_reconciliation', (collection) => {
      collection.index({ id: 1 }, { unique: true, name: 'rnfs_reconciliation_id' });
      collection.index({ state: 1, createdAt: 1 }, { name: 'rnfs_reconciliation_pending' });
      collection.index({ operationId: 1 }, { sparse: true, name: 'rnfs_reconciliation_operation' });
      collection.index({ correlationId: 1, createdAt: -1 }, { sparse: true, name: 'rnfs_reconciliation_correlation' });
      collection.index({ tenantId: 1, mount: 1, createdAt: -1 }, { sparse: true, name: 'rnfs_reconciliation_tenant_mount' });
      collection.index({ expiresAt: 1 }, { expireAfterSeconds: 0, sparse: true, name: 'rnfs_reconciliation_expiry' });
    }, { failFast: true });
  }

  async down(context = {}) {
    const Schema = resolveSchema(context, this);
    for (const name of [...COLLECTIONS].reverse()) {
      if (typeof Schema.dropIfExists === 'function') await Schema.dropIfExists(name);
      else await Schema.drop(name);
    }
  }
}

function resolveSchema(context = {}, instance = null) {
  const app = context?.app || context?.application || globalThis.app || null;
  const schema = instance?.Schema
    || context?.Schema
    || context?.schema
    || safeResolve(app, 'schema')
    || safeResolve(app, 'database.schema')
    || globalThis.Schema
    || null;
  if (!schema || typeof schema.table !== 'function') {
    throw new TypeError('RawNode Schema service is required. Inject it in the migration constructor or pass { Schema } to up/down.');
  }
  return schema;
}

function safeResolve(app, key) {
  try { return app?.resolve?.(key) ?? app?.container?.resolve?.(key) ?? null; }
  catch { return null; }
}

async function ensureCollection(Schema, name) {
  if (typeof Schema.ensureCollection === 'function') return Schema.ensureCollection(name);
  if (typeof Schema.create !== 'function') throw new TypeError('Schema must expose ensureCollection() or create().');
  try { return await Schema.create(name, () => {}); }
  catch (error) {
    if (/already exists|namespace exists|duplicate/i.test(error?.message || '')) return null;
    throw error;
  }
}
```

## Change 54: `src/fs/package.json`

**File**: `src/fs/package.json`

**Anchor**: Locate this exact line or block:

```json
{
  "name": "rawnode-fs-enterprise-patch",
  "version": "2.1.0",
  "type": "module",
  "private": true,
  "description": "Production-grade RawNode filesystem module with expanded enterprise drivers",
  "imports": {
    "#fs": "./src/fs/index.js",
    "#fs/*": "./src/fs/*",
    "#providers/*": "./src/foundation/providers/*",
    "#support/*": "./src/support/*"
  },
  "bin": {
    "rnfs": "./bin/rnfs.js"
  },
  "scripts": {
    "test": "node --test tests/*.test.js"
  }
}
```

**Action**: Replace it with:

**Payload**:

```json
{
  "name": "rawnode-fs",
  "version": "3.0.0",
  "description": "RawNode FS — zero-dependency, stream-first, multi-cloud storage execution platform",
  "keywords": [
    "rawnode",
    "filesystem",
    "storage",
    "object-storage",
    "streaming",
    "zero-dependency",
    "s3",
    "gcs",
    "azure",
    "webdav"
  ],
  "homepage": "https://rawnode.org",
  "license": "MIT",
  "author": "RawNode",
  "type": "module",
  "main": "./src/fs/index.js",
  "module": "./src/fs/index.js",
  "types": "./types/index.d.ts",
  "sideEffects": false,
  "engines": {
    "node": ">=20.19.0"
  },
  "bin": {
    "rnfs": "./bin/rnfs.js",
    "rawnode-fs": "./bin/rnfs.js"
  },
  "imports": {
    "#fs": "./src/fs/index.js",
    "#fs/*": "./src/fs/*",
    "#providers/*": "./src/foundation/providers/*",
    "#support/*": "./src/support/*"
  },
  "exports": {
    ".": {
      "types": "./types/index.d.ts",
      "import": "./src/fs/index.js"
    },
    "./provider": {
      "types": "./types/provider.d.ts",
      "import": "./src/fs/RNFSServiceProvider.js"
    },
    "./drivers": {
      "types": "./types/drivers.d.ts",
      "import": "./src/fs/drivers/index.js"
    },
    "./contracts": {
      "types": "./types/contracts.d.ts",
      "import": "./src/fs/contracts/index.js"
    },
    "./operation": {
      "types": "./types/operation.d.ts",
      "import": "./src/fs/operation/index.js"
    },
    "./metadata": {
      "types": "./types/metadata.d.ts",
      "import": "./src/fs/metadata/index.js"
    },
    "./security": {
      "types": "./types/security.d.ts",
      "import": "./src/fs/security/index.js"
    },
    "./observability": {
      "types": "./types/observability.d.ts",
      "import": "./src/fs/observability/index.js"
    },
    "./consistency": {
      "types": "./types/metadata.d.ts",
      "import": "./src/fs/consistency/index.js"
    },
    "./http": {
      "import": "./src/fs/http/index.js"
    },
    "./testing": {
      "types": "./types/testing.d.ts",
      "import": "./src/fs/testing/index.js"
    },
    "./config": {
      "types": "./types/config.d.ts",
      "import": "./config/filesystem.js"
    },
    "./package.json": "./package.json"
  },
  "files": [
    "bin",
    "config",
    "contracts",
    "database/migrations",
    "docs",
    "src/fs",
    "src/foundation/providers/RNFSServiceProvider.js",
    "src/foundation/providers/FileSystemServiceProvider.js",
    "types",
    "README.md",
    "CHANGELOG.md",
    "UPGRADE.md",
    "COMPATIBILITY.md",
    "LICENSE"
  ],
  "scripts": {
    "test": "node tools/run-tests.mjs",
    "test:compat": "node tools/check-compatibility.mjs",
    "test:security": "node --test tests/security-hardening.test.js tests/http-client.test.js tests/fuzz.test.js",
    "test:conformance": "node --test tests/driver-conformance.test.js",
    "check": "node tools/check-source.mjs && node tools/check-exports.mjs && node tools/check-zero-deps.mjs && node tools/check-compatibility.mjs",
    "check:types": "node tools/check-types.mjs",
    "doctor": "node ./bin/rnfs.js doctor --json --compact",
    "bench": "node benchmarks/run.mjs",
    "manifest": "node tools/build-manifest.mjs",
    "prepack": "npm run check && npm test && npm run check:types && npm run manifest"
  },
  "dependencies": {},
  "optionalDependencies": {},
  "peerDependencies": {}
}
```

## Change 55: `src/fs/README.md`

**File**: `src/fs/README.md`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

````markdown
# RawNode FS (RNFS)

RawNode FS is a zero-dependency, ESM-native, stream-first storage execution platform built from Node.js core primitives. It preserves the original RNFS direct API while adding explicit driver capabilities, immutable operation contexts, cancellation and deadlines, bounded admission control, partial-commit reporting, reconciliation records, hardened path/network/XML boundaries, bounded metadata, and production diagnostics.

## Quick start

```js
import { createRNFS } from 'rawnode-fs';

const storage = createRNFS({
  mounts: {
    local: { driver: 'local', root: './storage/app' },
  },
  audit: { enabled: false },
});

await storage.write('local://local/hello.txt', 'Hello RawNode');
const stream = await storage.read('local://local/hello.txt');
stream.pipe(process.stdout);
await storage.close();
```

Buffered convenience methods are intentionally bounded:

```js
const text = await storage.getText('local://local/hello.txt', {
  maxBytes: 64 * 1024,
});
```

## Framework integration

The canonical provider lives at `src/fs/RNFSServiceProvider.js`. Foundation provider entrypoints are thin re-exports, so all aliases resolve one engine and one Laravel-like storage manager:

```js
app.fs();
app.storage();
app.disk('private');
```

Container aliases include `fs`, `rnfs`, `RNFS`, `filesystem`, `FileSystem`, `storage`, `Storage`, `files`, and `Files`.

## Verification

```bash
npm run check
npm test
npm run check:types
npm run bench -- --memory=200 --local=50 --samples=3 --bytes=1024
```

See `docs/RNFS_ENTERPRISE_AUDIT.md` for the source audit, architecture decisions, completed implementation scope, residual risks, and acceptance checklist.
````

## Change 56: `src/fs/CHANGELOG.md`

**File**: `src/fs/CHANGELOG.md`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```markdown
# Changelog

## 3.0.0 — Enterprise execution foundation

### Added

- Explicit, immutable driver capability descriptors and stable unsupported-operation errors.
- Immutable operation contexts with parent/child identity, correlation, cancellation, deadlines, delivery state, and redacted serialization.
- Bounded admission control for concurrent operations, queued operations, in-flight bytes, and queued bytes.
- Operation execution metrics, versioned events, stream-lifetime tracking, and observability isolation.
- Partial-commit errors and reconciliation records for object/metadata finalization failures.
- Bounded metadata adapters with cursor pagination, optimistic metadata revisions, batch methods, health, and RawMongo indexes.
- SSRF/DNS-pinning policy, bounded XML parsing, stronger URI/path validation, and local symlink defenses.
- Bounded audit queue with overflow policy, redaction, optional fsync, and tamper-evident hash chaining.
- `verify`, bounded `getBuffer`/`getText`, capability, execution, reconciliation, and richer health APIs.
- Strict NodeNext declarations, package subpaths, compatibility probes, fuzz tests, fault-injection tests, and reproducible benchmarks.

### Changed

- `src/fs/RNFSServiceProvider.js` is canonical; Foundation provider files now re-export it.
- `Storage` resolves the storage manager; `FileSystem` resolves the RNFS engine.
- HTTP/CDN drivers explicitly report read-only capability state.
- Ambiguous streamed mutations are not automatically retried.
- Encrypted append is rejected for the legacy whole-object AES-GCM format rather than producing corrupt ciphertext.

### Fixed

- Linux case-sensitive import failure between `HttpReadOnlyDriver.js` and `HttpReadonlyDriver.js`.
- Read operation accounting completing before the returned stream settled.
- Local `ifNoneMatch: '*'` being ignored.
- Metadata projection/cursor failures and unbounded RawMongo `toArray()` behavior.
- Deadline promises that could remain unresolved after unref'ed operational timers.
- Stale hashes after append and metadata/finalization failures being reported as ordinary success.
```

## Change 57: `src/fs/UPGRADE.md`

**File**: `src/fs/UPGRADE.md`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

````markdown
# Upgrading RawNode FS to 3.0

## Compatibility position

The upgrade is additive for valid URIs, direct RNFS methods, driver aliases, and framework helpers. `compat` remains the direct-construction default. Production-strengthened behavior is selected through `FS_PROFILE=production` or equivalent configuration.

## Intentional safety changes

1. Invalid, encoded, and double-encoded traversal now fails closed.
2. `getBuffer()` and `getText()` require an explicit positive `maxBytes`.
3. Legacy whole-object AES-GCM encrypted objects cannot be appended in place; rewrite the complete plaintext instead.
4. Production defaults deny private-network remote endpoints unless explicitly allowed and use collision-resistant tenant path prefixes.
5. Unsupported conditional operations fail with `RNFS_PRECONDITION_UNSUPPORTED` rather than silently emulating unsafe check-then-write behavior.

## Provider consolidation

Register only one of the compatible provider entrypoints. Both now resolve the same class:

```js
import RNFSServiceProvider from '#providers/RNFSServiceProvider.js';
// or
import { RNFSServiceProvider } from '#fs';
```

Duplicate registration no longer requires two implementations, but the application provider manager should still reject or deduplicate duplicate provider identities.

## Metadata migration

Run `database/migrations/20260731000000_create_rnfs_enterprise_collections.js` when RawMongo metadata or reconciliation persistence is enabled. Existing records remain readable; new fields are additive.

## Tenant paths

Development/compat uses the historical sanitized path. Production defaults to a readable sanitized prefix plus a SHA-256-derived suffix. Existing tenants may retain `pathStrategy: 'legacy'` during migration, then copy data to the hashed prefix before switching.

## Installation overlay

The generated overlay is dry-run by default:

```bash
node install.mjs --root=/path/to/rawnode
node install.mjs --root=/path/to/rawnode --apply

node rollback.mjs --root=/path/to/rawnode
node rollback.mjs --root=/path/to/rawnode --apply
```
````

## Change 58: `src/fs/COMPATIBILITY.md`

**File**: `src/fs/COMPATIBILITY.md`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```markdown
# Compatibility

The machine-readable compatibility contract is `contracts/v2-public-manifest.json`.

## Profiles

- `compat`: historical URI permissiveness, development policy defaults, legacy tenant paths, and opt-in network hardening where required by existing deployments.
- `production`: strict scheme/mount checks, deny-by-default policy, collision-resistant tenant paths, and private/reserved network denial unless explicitly configured.
- `strict`: production-style contract enforcement plus mutation restrictions after initialization.

## Preserved contracts

- `RNFS`, `createRNFS`, providers, facades, metadata adapters, policy, metrics, audit, all original driver families, and original direct methods.
- URI shape `<scheme>://<mount>/<path>`.
- `read()` returns a stream.
- `search()` remains array-compatible; `searchPage()` exposes cursor pagination explicitly.
- Existing provider aliases and `app.fs()`, `app.storage()`, and `app.disk(name)`.

## Compatibility adapters

- `HttpReadOnlyDriver.js` re-exports the canonical `HttpReadonlyDriver.js` implementation to preserve import spelling and fix case-sensitive filesystems.
- Foundation `RNFSServiceProvider.js` and `FileSystemServiceProvider.js` re-export the module-owned canonical provider.
```

## Change 59: `src/fs/LICENSE`

**File**: `src/fs/LICENSE`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```text
MIT License

Copyright (c) 2026 RawNode

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Change 60: `src/fs/bin/rnfs.js`

**File**: `src/fs/bin/rnfs.js`

**Anchor**: Locate this exact line or block:

```js
#!/usr/bin/env node
'use strict';

import process from 'node:process';
import { createReadStream } from 'node:fs';
import { createRNFS } from '../src/fs/index.js';

const rnfs = createRNFS({ mounts: { local: { driver: 'local', root: process.cwd() } }, audit: { enabled: false } });

const [cmd, uriOrPath, maybeDst] = process.argv.slice(2);
const uri = (p) => String(p || '').includes('://') ? p : `local://local/${p || ''}`;

try {
  if (cmd === 'list') {
    console.log(JSON.stringify(await rnfs.list(uri(uriOrPath || '/')), null, 2));
  } else if (cmd === 'stat') {
    console.log(JSON.stringify(await rnfs.stat(uri(uriOrPath)), null, 2));
  } else if (cmd === 'cat') {
    const s = await rnfs.read(uri(uriOrPath));
    s.pipe(process.stdout);
  } else if (cmd === 'put') {
    if (!maybeDst) throw new Error('Usage: rnfs put <local-file> <rnfs-uri>');
    console.log(JSON.stringify(await rnfs.write(uri(maybeDst), createReadStream(uriOrPath)), null, 2));
  } else {
    console.log('Usage: rnfs list|stat|cat <uri-or-path> OR rnfs put <local-file> <uri-or-path>');
  }
} finally {
  await rnfs.close();
}
```

**Action**: Replace it with:

**Payload**:

```js
#!/usr/bin/env node
'use strict';

import process from 'node:process';
import path from 'node:path';
import { createReadStream } from 'node:fs';
import { stat as fileStat } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import { pathToFileURL } from 'node:url';
import { createRNFS } from '../src/fs/index.js';

const DESTRUCTIVE = new Set(['remove', 'rm', 'delete', 'move', 'mv']);

function parse(argv) {
  const args = [];
  const options = Object.create(null);
  for (let index = 0; index < argv.length; index++) {
    const value = argv[index];
    if (!value.startsWith('--')) { args.push(value); continue; }
    const equal = value.indexOf('=');
    if (equal !== -1) {
      options[value.slice(2, equal)] = value.slice(equal + 1);
      continue;
    }
    const name = value.slice(2);
    const next = argv[index + 1];
    if (next !== undefined && !next.startsWith('--')) {
      options[name] = next;
      index++;
    } else options[name] = true;
  }
  return { args, options };
}

function bool(value, fallback = false) {
  if (value == null) return fallback;
  if (value === true) return true;
  return ['1', 'true', 'yes', 'on'].includes(String(value).toLowerCase());
}
function number(value, fallback = undefined) {
  if (value == null || value === '') return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}
function uri(value, disk = 'local') {
  const text = String(value || '');
  return text.includes('://') ? text : `local://${disk}/${text.replace(/^\/+/, '')}`;
}
function json(value, compact = false) {
  process.stdout.write(`${JSON.stringify(value, null, compact ? 0 : 2)}\n`);
}
function errorJson(error, verbose = false) {
  return {
    ok: false,
    error: {
      name: error?.name || 'Error',
      code: error?.code || null,
      message: error?.message || String(error),
      status: error?.status || null,
      retryable: error?.retryable === true,
      delivery: error?.delivery || null,
      committed: error?.committed === true,
      details: error?.details || null,
      ...(verbose ? { stack: error?.stack || null } : {}),
    },
  };
}
function usage() {
  process.stdout.write([
    'RawNode FS enterprise CLI',
    '',
    '  rnfs list [uri-or-path] [--limit=100] [--cursor=TOKEN]',
    '  rnfs stat <uri-or-path>',
    '  rnfs cat <uri-or-path>',
    '  rnfs put <local-file> <uri-or-path> [--content-type=TYPE]',
    '  rnfs copy <source> <destination>',
    '  rnfs move <source> <destination> --apply',
    '  rnfs remove <uri-or-path> --apply',
    '  rnfs verify <uri-or-path> [--sha256=HEX]',
    '  rnfs capabilities [mount]',
    '  rnfs doctor',
    '',
    'Options:',
    '  --root=PATH       Local mount root (default: current directory)',
    '  --disk=NAME       Mount name for paths without a URI',
    '  --config=FILE     Load an ESM RNFS configuration object',
    '  --timeout=MS      Operation deadline',
    '  --json            Machine-readable output where applicable',
    '  --compact         Compact JSON output',
    '  --apply           Execute destructive move/remove commands',
    '  --verbose         Include stack traces in errors',
    '',
  ].join('\n'));
}

async function loadConfiguration(options) {
  if (options.config) {
    const absolute = path.resolve(String(options.config));
    const module = await import(pathToFileURL(absolute).href);
    const configured = module.default ?? module.config ?? module;
    if (!configured || typeof configured !== 'object') throw new TypeError('RNFS configuration module must export an object.');
    return structuredClone(configured);
  }
  const disk = String(options.disk || 'local');
  return {
    compatibility: { profile: 'compat' },
    audit: { enabled: false },
    health: { heartbeatMs: 0 },
    execution: {
      defaultTimeoutMs: number(options.timeout, 30_000),
      maxConcurrent: 16,
      maxQueued: 128,
    },
    mounts: {
      [disk]: {
        driver: 'local',
        root: path.resolve(String(options.root || process.cwd())),
        followSymlinks: false,
      },
    },
  };
}

const { args, options } = parse(process.argv.slice(2));
const command = String(args.shift() || 'help').toLowerCase();
const disk = String(options.disk || 'local');
const controller = new AbortController();
const onSignal = (name) => controller.abort(Object.assign(new Error(`RNFS command interrupted by ${name}.`), { code: 'RNFS_CLI_INTERRUPTED' }));
const sigint = () => onSignal('SIGINT');
const sigterm = () => onSignal('SIGTERM');
process.once('SIGINT', sigint);
process.once('SIGTERM', sigterm);

let rnfs = null;
try {
  if (command === 'help' || command === '--help' || command === '-h') {
    usage();
  } else {
    const configuration = await loadConfiguration(options);
    rnfs = createRNFS(configuration);
    await rnfs.init();
    const operationOptions = {
      signal: controller.signal,
      timeoutMs: number(options.timeout),
    };

    if (command === 'list' || command === 'ls') {
      const result = await rnfs.list(uri(args[0] || '/', disk), {
        ...operationOptions,
        limit: number(options.limit),
        cursor: options.cursor,
        delimiter: options.delimiter,
      });
      json({ ok: true, ...result }, bool(options.compact));
    } else if (command === 'stat') {
      json({ ok: true, stat: await rnfs.stat(uri(args[0], disk), operationOptions) }, bool(options.compact));
    } else if (command === 'cat') {
      if (!args[0]) throw new Error('Usage: rnfs cat <uri-or-path>');
      const stream = await rnfs.read(uri(args[0], disk), operationOptions);
      await pipeline(stream, process.stdout, { signal: controller.signal, end: false });
    } else if (command === 'put') {
      const [source, destination] = args;
      if (!source || !destination) throw new Error('Usage: rnfs put <local-file> <uri-or-path>');
      const info = await fileStat(path.resolve(source));
      if (!info.isFile()) throw new Error(`Source is not a regular file: ${source}`);
      const result = await rnfs.write(uri(destination, disk), createReadStream(path.resolve(source)), {
        ...operationOptions,
        contentLength: info.size,
        contentType: options['content-type'] || 'application/octet-stream',
        overwrite: !bool(options['no-overwrite']),
      });
      json({ ok: true, result }, bool(options.compact));
    } else if (command === 'copy' || command === 'cp') {
      const [source, destination] = args;
      if (!source || !destination) throw new Error('Usage: rnfs copy <source> <destination>');
      const result = await rnfs.copy(uri(source, disk), uri(destination, disk), operationOptions);
      json({ ok: true, result }, bool(options.compact));
    } else if (command === 'move' || command === 'mv') {
      const [source, destination] = args;
      if (!source || !destination) throw new Error('Usage: rnfs move <source> <destination> --apply');
      if (!bool(options.apply)) {
        json({ ok: true, dryRun: true, command: 'move', source: uri(source, disk), destination: uri(destination, disk) }, bool(options.compact));
      } else {
        const result = await rnfs.move(uri(source, disk), uri(destination, disk), operationOptions);
        json({ ok: true, result }, bool(options.compact));
      }
    } else if (command === 'remove' || command === 'rm' || command === 'delete') {
      const target = args[0];
      if (!target) throw new Error('Usage: rnfs remove <uri-or-path> --apply');
      if (!bool(options.apply)) {
        json({ ok: true, dryRun: true, command: 'remove', target: uri(target, disk) }, bool(options.compact));
      } else {
        const result = await rnfs.remove(uri(target, disk), { ...operationOptions, recursive: bool(options.recursive) });
        json({ ok: true, result }, bool(options.compact));
      }
    } else if (command === 'verify') {
      const target = args[0];
      if (!target) throw new Error('Usage: rnfs verify <uri-or-path> [--sha256=HEX]');
      const result = await rnfs.verify(uri(target, disk), { ...operationOptions, expectedSha256: options.sha256 });
      json({ ok: true, result }, bool(options.compact));
    } else if (command === 'capabilities') {
      json({ ok: true, capabilities: rnfs.capabilities(args[0] || null) }, bool(options.compact));
    } else if (command === 'doctor') {
      const health = await rnfs.health({ probe: bool(options.probe) });
      json({
        ok: health.ok !== false && health.state !== 'failed',
        health,
        capabilities: rnfs.capabilities(),
        execution: rnfs.executionSnapshot(),
      }, bool(options.compact));
      if (health.ok === false || health.state === 'failed') process.exitCode = 1;
    } else {
      throw Object.assign(new Error(`Unknown RNFS command '${command}'.`), { code: 'RNFS_CLI_UNKNOWN_COMMAND' });
    }
  }
} catch (error) {
  if (command !== 'cat' || bool(options.json)) json(errorJson(error, bool(options.verbose)), bool(options.compact));
  else process.stderr.write(`[rnfs] ${error?.message || error}\n`);
  process.exitCode = Number(error?.exitCode) || (error?.code === 'RNFS_CLI_UNKNOWN_COMMAND' ? 2 : 1);
} finally {
  process.off('SIGINT', sigint);
  process.off('SIGTERM', sigterm);
  try { await rnfs?.close?.(); }
  catch (error) {
    process.stderr.write(`[rnfs] close failed: ${error?.message || error}\n`);
    process.exitCode ||= 1;
  }
}
```

## Change 61: `src/fs/contracts/v2-public-manifest.json`

**File**: `src/fs/contracts/v2-public-manifest.json`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```json
{
  "schemaVersion": 2,
  "name": "RawNode FS public compatibility baseline and v3 additive contract",
  "baselineSource": "rawnode-src-fs-full-code(8).txt plus latest Foundation provider and filesystem(5).js",
  "compatibilityProfiles": {
    "compat": {
      "default": true,
      "uriSchemeMountMatch": "permissive",
      "policyDefault": "preserved from configuration; development default allow",
      "tenantPathStrategy": "legacy",
      "networkPrivateAddresses": "allowed unless configured otherwise"
    },
    "production": {
      "default": false,
      "uriSchemeMountMatch": "strict",
      "policyDefault": "deny",
      "tenantPathStrategy": "hashed",
      "networkPrivateAddresses": "denied by default"
    },
    "strict": {
      "default": false,
      "uriSchemeMountMatch": "strict",
      "mountMutationAfterInit": "denied"
    }
  },
  "rootExports": [
    "AdmissionController",
    "AuditLogger",
    "AzureBlobDriver",
    "BackblazeB2Driver",
    "BaseDriver",
    "CephObjectStorageDriver",
    "CloudflareR2Driver",
    "DeliveryState",
    "DigitalOceanSpacesDriver",
    "FileSystem",
    "FileSystemServiceProvider",
    "Files",
    "GCSDriver",
    "HttpReadOnlyDriver",
    "LinodeObjectStorageDriver",
    "LocalDriver",
    "MemoryDriver",
    "MemoryMetadata",
    "Metrics",
    "MinioDriver",
    "NetworkPolicy",
    "OperationContext",
    "OperationDeadline",
    "OperationExecutor",
    "PolicyEngine",
    "RNFS",
    "RNFSServiceProvider",
    "RawMongoMetadata",
    "ReconciliationRegistry",
    "S3CompatibleDriver",
    "S3Driver",
    "ScalewayObjectStorageDriver",
    "Storage",
    "StorageCapability",
    "VultrObjectStorageDriver",
    "WasabiDriver",
    "WebDAVDriver",
    "createRNFS"
  ],
  "subpathExports": [
    ".",
    "./provider",
    "./drivers",
    "./contracts",
    "./operation",
    "./metadata",
    "./security",
    "./observability",
    "./consistency",
    "./http",
    "./testing",
    "./config",
    "./package.json"
  ],
  "classes": {
    "RNFS": [
      "mount(name, mountConfig = {})",
      "init()",
      "close(options = {})",
      "read(uri, options = {}, context = {})",
      "write(uri, input, options = {}, context = {})",
      "append(uri, input, options = {}, context = {})",
      "copy(sourceUri, destinationUri, options = {}, context = {})",
      "move(sourceUri, destinationUri, options = {}, context = {})",
      "remove(uri, options = {}, context = {})",
      "mkdir(uri, options = {}, context = {})",
      "exists(uri, options = {}, context = {})",
      "stat(uri, options = {}, context = {})",
      "list(uri, options = {}, context = {})",
      "presign(uri, options = {}, context = {})",
      "setMetadata(uri, patch = {}, options = {}, context = {})",
      "getMetadata(uri, options = {}, context = {})",
      "search(filter = {}, options = {}, context = {})",
      "setPermissions(uri, acl, options = {}, context = {})",
      "getPermissions(uri, options = {}, context = {})",
      "checkAccess(uriOrResource, action, authContext = {}, attrs = {})",
      "createMultipart(uri, options = {}, context = {})",
      "uploadPart(uri, part = {}, options = {}, context = {})",
      "completeMultipart(uri, data = {}, options = {}, context = {})",
      "abortMultipart(uri, data = {}, options = {}, context = {})",
      "verify(uri, options = {}, context = {})",
      "getBuffer(uri, options = {}, context = {})",
      "getText(uri, options = {}, context = {})",
      "capabilities(name = null)",
      "snapshotMetrics()",
      "prometheusMetrics(options = {})",
      "executionSnapshot(options = {})",
      "reconciliationStatus(options = {})",
      "health(options = {})"
    ],
    "RNFSServiceProvider": [
      "register()",
      "init()",
      "boot(context = {})",
      "teardown()",
      "config()",
      "fs()",
      "storage()",
      "mountUri(mountName, objectPath = \"\")",
      "metrics()",
      "prometheus(options = {})",
      "health(options = {})"
    ],
    "RawNodeStorageManager": [
      "engine()",
      "config()",
      "defaultDisk()",
      "mountUri(name, objectPath = \"\")",
      "disk(name)",
      "forTenant(tenantId, options = {})",
      "read()",
      "get()",
      "write()",
      "put()",
      "append()",
      "copy()",
      "move()",
      "remove()",
      "delete()",
      "mkdir()",
      "exists()",
      "stat()",
      "list()",
      "presign()",
      "temporaryUrl()",
      "setMetadata()",
      "getMetadata()",
      "search()",
      "searchPage()",
      "verify()",
      "getBuffer()",
      "getText()",
      "capabilities()",
      "execution()",
      "reconciliation()",
      "metrics()",
      "health()"
    ],
    "RawNodeStorageDisk": [
      "uri()",
      "read()",
      "get()",
      "write()",
      "put()",
      "append()",
      "remove()",
      "delete()",
      "mkdir()",
      "exists()",
      "stat()",
      "list()",
      "presign()",
      "temporaryUrl()",
      "setMetadata()",
      "getMetadata()",
      "copy()",
      "move()",
      "verify()",
      "getBuffer()",
      "getText()",
      "capabilities()"
    ]
  },
  "driverAliases": {
    "local": "local",
    "file": "local",
    "s3": "s3",
    "aws": "s3",
    "s3-compatible": "s3-compatible",
    "s3compatible": "s3-compatible",
    "s3compat": "s3-compatible",
    "object": "s3-compatible",
    "objectstorage": "s3-compatible",
    "spaces": "spaces",
    "digitalocean": "spaces",
    "digital-ocean": "spaces",
    "digitalocean-spaces": "spaces",
    "digital-ocean-spaces": "spaces",
    "do": "spaces",
    "r2": "r2",
    "cloudflare": "r2",
    "cloudflare-r2": "r2",
    "wasabi": "wasabi",
    "b2": "b2",
    "backblaze": "b2",
    "backblaze-b2": "b2",
    "linode": "linode",
    "linode-objects": "linode",
    "linode-object-storage": "linode",
    "vultr": "vultr",
    "vultr-objects": "vultr",
    "scaleway": "scaleway",
    "scaleway-objects": "scaleway",
    "minio": "minio",
    "ceph": "ceph",
    "radosgw": "ceph",
    "garage": "garage",
    "seaweedfs": "seaweedfs",
    "oracle": "oracle",
    "oci": "oracle",
    "google-s3": "google-s3",
    "gcs-s3": "google-s3",
    "gcs": "gcs",
    "google": "gcs",
    "gcp": "gcs",
    "google-cloud-storage": "gcs",
    "firebase": "gcs",
    "azure": "azure",
    "abs": "azure",
    "blob": "azure",
    "azure-blob": "azure",
    "webdav": "webdav",
    "dav": "webdav",
    "memory": "memory",
    "mem": "memory",
    "testing": "memory",
    "http": "http",
    "https": "http",
    "cdn": "http"
  },
  "errorCodes": [
    "RNFS_ABORTED",
    "RNFS_ADMISSION_CLOSED",
    "RNFS_ADMISSION_REJECTED",
    "RNFS_AUDIT_BACKPRESSURE",
    "RNFS_AUDIT_CLOSED",
    "RNFS_BAD_REQUEST",
    "RNFS_CAPABILITY_UNSUPPORTED",
    "RNFS_CLOSED",
    "RNFS_CONFIGURATION_ERROR",
    "RNFS_CONFLICT",
    "RNFS_DEADLINE_EXCEEDED",
    "RNFS_DRIVER_INVALID",
    "RNFS_DRIVER_UNKNOWN",
    "RNFS_FORBIDDEN",
    "RNFS_HTTP_CLOSED",
    "RNFS_HTTP_ERROR",
    "RNFS_HTTP_STATUS",
    "RNFS_HTTP_TIMEOUT",
    "RNFS_INTEGRITY_ERROR",
    "RNFS_LOCAL_MOUNT_ESCAPE",
    "RNFS_LOCAL_SYMLINK_DENIED",
    "RNFS_METADATA_CLOSED",
    "RNFS_METADATA_REVISION_CONFLICT",
    "RNFS_METADATA_UNKNOWN",
    "RNFS_MOUNTS_FROZEN",
    "RNFS_MOUNT_UNKNOWN",
    "RNFS_NETWORK_DNS_EMPTY",
    "RNFS_NETWORK_HOST_DENIED",
    "RNFS_NETWORK_HOST_NOT_ALLOWED",
    "RNFS_NETWORK_PRIVATE_ADDRESS_DENIED",
    "RNFS_NETWORK_PROTOCOL_DENIED",
    "RNFS_NETWORK_URL_CREDENTIALS_DENIED",
    "RNFS_NOT_FOUND",
    "RNFS_NOT_IMPLEMENTED",
    "RNFS_OPERATION_ABORTED",
    "RNFS_PARTIAL_COMMIT",
    "RNFS_PRECONDITION_FAILED",
    "RNFS_PRECONDITION_UNSUPPORTED",
    "RNFS_READONLY",
    "RNFS_S3_MULTIPART",
    "RNFS_SECURITY_ERROR",
    "RNFS_STREAM_CLOSED_EARLY",
    "RNFS_TOO_LARGE",
    "RNFS_WRITE_STREAM_INCOMPLETE",
    "RNFS_XML_DECLARATION_DENIED"
  ],
  "eventNames": [
    "fs:provider:init",
    "fs:booting",
    "fs:ready",
    "fs:failed",
    "fs:disabled",
    "fs:closing",
    "fs:closed",
    "fs:close:failed",
    "fs:error",
    "fs:health",
    "fs:operation:start",
    "fs:operation:success",
    "fs:operation:error",
    "fs:object:written",
    "fs:reconciliation:required"
  ],
  "metricNames": [
    "operations_total",
    "operations_ok_total",
    "operations_error_total",
    "operations_active",
    "operation_duration_ms",
    "operation_queue_ms",
    "bytes_transferred_total",
    "audit_failures_total",
    "partial_failures_total",
    "reconciliation_pending"
  ],
  "uriContract": {
    "format": "<scheme>://<mount>/<path>",
    "examples": [
      "local://local/docs/a.txt",
      "memory://memory/cache/key",
      "s3://archive/path/to/object"
    ],
    "pathNormalization": "POSIX-style canonical path; traversal, controls, null bytes, encoded traversal, and double-encoded traversal fail closed",
    "compatibility": "existing valid URIs remain valid; strict profile additionally enforces scheme-to-mount consistency"
  },
  "representativeReturnShapes": {
    "write": {
      "ok": 1,
      "size": "number",
      "etag": "string|null",
      "hashes": {
        "sha256": "hex"
      },
      "metadata": "MetadataRecord"
    },
    "list": {
      "items": "array",
      "nextCursor": "string|number|null",
      "truncated": "boolean"
    },
    "move": {
      "copied": true,
      "verified": "boolean|undefined",
      "sourceDeleted": "boolean|null",
      "state": "committed|partiallyCommitted",
      "atomic": "boolean"
    },
    "capabilities": {
      "contractVersion": 1,
      "driver": "string",
      "readOnly": "boolean",
      "capabilities": "string[]",
      "details": "object"
    },
    "error": {
      "name": "string",
      "code": "RNFS_*",
      "status": "number",
      "retryable": "boolean",
      "delivery": "string|null",
      "committed": "boolean",
      "details": "object|null"
    }
  },
  "defaultConfigurationKeys": [
    "enabled",
    "default",
    "failFast",
    "strictConfig",
    "autoDisableIncompleteMounts",
    "bootTimeoutMs",
    "closeTimeoutMs",
    "compatibility",
    "audit",
    "limits",
    "execution",
    "encryption",
    "integrity",
    "health",
    "metrics",
    "network",
    "reconciliation",
    "tenancy",
    "policies",
    "metadata",
    "links",
    "mounts"
  ],
  "frameworkBindings": {
    "engine": [
      "fs",
      "rnfs",
      "RNFS",
      "filesystem",
      "FileSystem"
    ],
    "manager": [
      "storage",
      "storage.manager",
      "Storage",
      "files",
      "Files"
    ],
    "operations": [
      "fs.health",
      "fs.metrics",
      "fs.capabilities"
    ],
    "helpers": [
      "app.fs()",
      "app.storage()",
      "app.disk(name)"
    ]
  },
  "preservedQuirks": [
    "compat remains the default direct-construction profile",
    "search() returns an array by default and exposes cursor metadata non-enumerably where the adapter supports it",
    "read() returns a stream rather than a buffered value",
    "presign return shape remains driver-defined",
    "legacy tenant path normalization remains available under the compat profile"
  ],
  "securityChangesWithMigration": [
    "invalid or encoded traversal now fails closed",
    "encrypted append is rejected because whole-object AES-GCM append corrupts the envelope",
    "getBuffer/getText require explicit positive maxBytes",
    "production policy default is deny",
    "production tenant path strategy is collision-resistant hashed",
    "remote strict mode rejects private/reserved addresses and URL credentials"
  ]
}
```

## Change 62: `src/fs/types/config.d.ts`

**File**: `src/fs/types/config.d.ts`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```ts
import type { RNFSConfig } from './index.js';
declare const config: RNFSConfig;
export default config;
```

## Change 63: `src/fs/types/contracts.d.ts`

**File**: `src/fs/types/contracts.d.ts`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```ts
export { StorageCapability, DRIVER_CAPABILITY_CONTRACT_VERSION, ReadonlyCapabilitySet, normalizeCapability, normalizeCapabilities, normalizeCapabilityDetails, capabilitySnapshot, driverSupports, assertDriverCapability, isMutationCapability } from './index.js';
export type { DriverCapability, DriverCapabilityDescription, DriverCapabilitySnapshot } from './index.js';
```

## Change 64: `src/fs/types/drivers.d.ts`

**File**: `src/fs/types/drivers.d.ts`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```ts
export { BaseDriver, LocalDriver, MemoryDriver, S3Driver, S3CompatibleDriver, GCSDriver, AzureBlobDriver, WebDAVDriver, HttpReadOnlyDriver, DigitalOceanSpacesDriver, CloudflareR2Driver, WasabiDriver, BackblazeB2Driver, LinodeObjectStorageDriver, VultrObjectStorageDriver, ScalewayObjectStorageDriver, MinioDriver, CephObjectStorageDriver, DRIVER_ALIASES, DRIVER_FACTORIES, createS3CompatibleDriver, normalizeS3CompatibleOptions, resolveS3CompatibleProvider } from './index.js';
```

## Change 65: `src/fs/types/index.d.ts`

**File**: `src/fs/types/index.d.ts`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```ts
export type MaybePromise<T> = T | Promise<T>;

export interface ReadableLike extends AsyncIterable<Uint8Array | string> {
  readonly destroyed?: boolean;
  readonly readableEnded?: boolean;
  pipe<T>(destination: T, options?: unknown): T;
  on(event: string | symbol, listener: (...args: any[]) => void): this;
  once(event: string | symbol, listener: (...args: any[]) => void): this;
  removeListener(event: string | symbol, listener: (...args: any[]) => void): this;
  destroy(error?: Error): this;
  rnfsOperation?: OperationContext;
}

export type StorageInput = ReadableLike | AsyncIterable<Uint8Array | string> | Uint8Array | ArrayBuffer | string | Blob;
export type DriverCapability = string;

export interface RangeOptions { start?: number; end?: number; }
export interface AuthContext { userId?: string; id?: string; sub?: string; tenantId?: string; roles?: string[]; [key: string]: unknown; }
export interface OperationOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
  deadlineAt?: number;
  correlationId?: string;
  requestId?: string;
  tenantId?: string;
  principalId?: string;
  authContext?: AuthContext;
  idempotencyKey?: string;
  contentLength?: number;
  contentType?: string;
  metadata?: Record<string, unknown>;
  tags?: string[];
  ownerId?: string;
  visibility?: 'public' | 'private' | string;
  acl?: unknown;
  overwrite?: boolean;
  ifMatch?: string;
  ifNoneMatch?: string;
  metadataRevision?: number;
  range?: string | RangeOptions;
  maxBytes?: number;
  encrypt?: boolean;
  decrypt?: boolean;
  keyResolver?: KeyResolver;
  [key: string]: unknown;
}

export interface OperationCallContext {
  signal?: AbortSignal;
  timeoutMs?: number;
  deadlineAt?: number;
  correlationId?: string;
  requestId?: string;
  tenantId?: string;
  authContext?: AuthContext;
  idempotencyKey?: string;
  operationContext?: OperationContext;
  [key: string]: unknown;
}

export interface KeyResolution { key: Uint8Array; keyId?: string; id?: string; }
export type KeyResolver = (context: Record<string, unknown>) => MaybePromise<KeyResolution | null>;

export interface MetadataRecord {
  inodeId?: string;
  uri: string;
  scheme?: string;
  mount?: string;
  path?: string;
  tenantId?: string | null;
  ownerId?: string | null;
  size?: number | null;
  contentType?: string | null;
  visibility?: string | null;
  etag?: string | null;
  providerVersion?: string | null;
  hashes?: Record<string, string> | null;
  encryption?: Record<string, unknown> | null;
  acl?: unknown;
  tags?: string[];
  customMeta?: Record<string, unknown>;
  status?: string;
  metadataRevision?: number;
  createdAt?: string;
  updatedAt?: string;
  deletedAt?: string | null;
  [key: string]: unknown;
}

export interface ListResult<T = Record<string, unknown>> { items: T[]; nextCursor: string | number | null; truncated?: boolean; [key: string]: unknown; }
export interface SearchPage<T = MetadataRecord> { items: T[]; nextCursor: string | null; truncated: boolean; }
export interface WriteResult { ok?: number | boolean; size?: number; etag?: string | null; hashes?: Record<string, string>; metadata?: MetadataRecord; [key: string]: unknown; }
export interface MoveResult extends WriteResult { copied: boolean; verified?: boolean; sourceDeleted: boolean | null; state: string; atomic: boolean; }
export interface VerificationResult { ok: boolean; uri: string; sha256: string; expectedSha256?: string | null; bytes?: number; [key: string]: unknown; }

export interface DriverCapabilityDescription {
  supported: true;
  implementation: string;
  consistency: string;
  atomicity: string;
  range: unknown;
  cursor: unknown;
  checksum: unknown;
  sizeLimit: number | null;
  conditional: unknown;
  notes: string | null;
}
export interface DriverCapabilitySnapshot {
  contractVersion: number;
  driver: string;
  readOnly: boolean;
  capabilities: readonly string[];
  details: Readonly<Record<string, DriverCapabilityDescription>>;
}

export interface RNFSConfig {
  app?: unknown;
  profile?: string;
  compatibility?: string | { profile?: string; [key: string]: unknown };
  default?: string;
  strictScheme?: boolean;
  strictConfig?: boolean;
  mounts?: Record<string, DriverConfig>;
  limits?: { maxBytes?: number | string; [key: string]: unknown };
  execution?: AdmissionOptions & { defaultTimeoutMs?: number; historyLimit?: number; admission?: AdmissionOptions; [key: string]: unknown };
  metadata?: MetadataAdapter | ({ driver?: string; [key: string]: unknown });
  policies?: Record<string, unknown>;
  encryption?: { enabled?: boolean; keyResolver?: KeyResolver; [key: string]: unknown };
  keyResolver?: KeyResolver;
  audit?: AuditLogger | AuditLoggerOptions;
  metrics?: Metrics | MetricsOptions;
  reconciliation?: ReconciliationRegistry | Record<string, unknown>;
  driverFactories?: Record<string, (config: DriverConfig, fs: RNFS) => BaseDriver>;
  [key: string]: unknown;
}

export interface DriverConfig { driver?: string; type?: string; scheme?: string; instance?: BaseDriver | Record<string, unknown>; readOnly?: boolean; [key: string]: unknown; }
export interface MetadataAdapter {
  upsert(record: MetadataRecord, options?: { expectedRevision?: number }): Promise<MetadataRecord>;
  getByURI(uri: string, options?: Record<string, unknown>): Promise<MetadataRecord | null>;
  removeByURI(uri: string, options?: { expectedRevision?: number }): Promise<boolean>;
  search(filter?: Record<string, unknown>, options?: Record<string, unknown>): Promise<MetadataRecord[]>;
  searchPage?(filter?: Record<string, unknown>, options?: Record<string, unknown>): Promise<SearchPage>;
  count?(filter?: Record<string, unknown>): Promise<number>;
  ensureIndexes?(): Promise<unknown>;
  health?(): Promise<Record<string, unknown>>;
  close?(): Promise<void>;
}

export declare class RNFS {
  constructor(config?: RNFSConfig);
  readonly config: RNFSConfig;
  readonly mounts: Map<string, { name: string; scheme: string; driverName: string; driver: BaseDriver; config: DriverConfig }>;
  readonly state: string;
  mount(name: string, config: DriverConfig): this;
  init(): Promise<this>;
  close(options?: { ignoreErrors?: boolean }): Promise<void>;
  read(uri: string, options?: OperationOptions, context?: OperationCallContext): Promise<ReadableLike>;
  write(uri: string, input: StorageInput, options?: OperationOptions, context?: OperationCallContext): Promise<WriteResult>;
  append(uri: string, input: StorageInput, options?: OperationOptions, context?: OperationCallContext): Promise<WriteResult>;
  copy(source: string, destination: string, options?: OperationOptions, context?: OperationCallContext): Promise<MoveResult>;
  move(source: string, destination: string, options?: OperationOptions, context?: OperationCallContext): Promise<MoveResult>;
  remove(uri: string, options?: OperationOptions, context?: OperationCallContext): Promise<unknown>;
  mkdir(uri: string, options?: OperationOptions, context?: OperationCallContext): Promise<unknown>;
  exists(uri: string, options?: OperationOptions, context?: OperationCallContext): Promise<boolean>;
  stat(uri: string, options?: OperationOptions, context?: OperationCallContext): Promise<Record<string, unknown>>;
  list(uri: string, options?: OperationOptions, context?: OperationCallContext): Promise<ListResult>;
  presign(uri: string, options?: OperationOptions, context?: OperationCallContext): Promise<unknown>;
  setMetadata(uri: string, metadata: Record<string, unknown>, options?: OperationOptions, context?: OperationCallContext): Promise<MetadataRecord>;
  getMetadata(uri: string, options?: OperationOptions, context?: OperationCallContext): Promise<MetadataRecord | null>;
  search(filter?: Record<string, unknown>, options?: OperationOptions, context?: OperationCallContext): Promise<MetadataRecord[] | SearchPage>;
  setPermissions(uri: string, acl: unknown, options?: OperationOptions, context?: OperationCallContext): Promise<MetadataRecord>;
  getPermissions(uri: string, options?: OperationOptions, context?: OperationCallContext): Promise<unknown>;
  checkAccess(uriOrResource: string, action: string, authContext?: AuthContext, attributes?: Record<string, unknown>): Promise<boolean>;
  createMultipart(uri: string, options?: OperationOptions, context?: OperationCallContext): Promise<Record<string, unknown>>;
  uploadPart(uri: string, part?: Record<string, unknown>, options?: OperationOptions, context?: OperationCallContext): Promise<Record<string, unknown>>;
  completeMultipart(uri: string, data?: Record<string, unknown>, options?: OperationOptions, context?: OperationCallContext): Promise<Record<string, unknown>>;
  abortMultipart(uri: string, data?: Record<string, unknown>, options?: OperationOptions, context?: OperationCallContext): Promise<Record<string, unknown>>;
  verify(uri: string, options?: OperationOptions & { expectedSha256?: string }, context?: OperationCallContext): Promise<VerificationResult>;
  getBuffer(uri: string, options: OperationOptions & { maxBytes: number }, context?: OperationCallContext): Promise<Uint8Array>;
  getText(uri: string, options: OperationOptions & { maxBytes: number; encoding?: string }, context?: OperationCallContext): Promise<string>;
  capabilities(mount?: string | null): DriverCapabilitySnapshot | Record<string, DriverCapabilitySnapshot>;
  snapshotMetrics(): MetricsSnapshot;
  prometheusMetrics(options?: { prefix?: string }): string;
  executionSnapshot(options?: { includeSubjects?: boolean }): ExecutorSnapshot;
  reconciliationStatus(options?: Record<string, unknown>): Promise<readonly ReconciliationRecord[]>;
  health(options?: OperationOptions): Promise<Record<string, unknown>>;
}

export declare function createRNFS(config?: RNFSConfig): RNFS;
export default createRNFS;

export declare class RNFSError extends Error {
  code: string;
  status: number;
  retryable: boolean;
  retryAfterMs: number | null;
  details: Record<string, unknown> | null;
  operationId: string | null;
  correlationId: string | null;
  delivery: string | null;
  committed: boolean;
  constructor(message: string, options?: Record<string, unknown>);
  withOperation(operation: OperationContext, options?: Record<string, unknown>): this;
  toJSON(options?: Record<string, unknown>): Record<string, unknown>;
}
export declare class RNFSConfigurationError extends RNFSError {}
export declare class RNFSCapabilityError extends RNFSError {}
export declare class RNFSOperationAbortedError extends RNFSError {}
export declare class RNFSDeadlineExceededError extends RNFSError {}
export declare class RNFSAdmissionRejectedError extends RNFSError {}
export declare class RNFSPreconditionFailedError extends RNFSError {}
export declare class RNFSPartialCommitError extends RNFSError {}
export declare class RNFSIntegrityError extends RNFSError {}
export declare class RNFSSecurityError extends RNFSError {}
export declare function rnfsError(message: string, options?: Record<string, unknown>): RNFSError;
export declare function badRequest(message: string, details?: unknown): RNFSError;
export declare function forbidden(message?: string, details?: unknown): RNFSError;
export declare function notFound(message?: string, details?: unknown): RNFSError;
export declare function conflict(message?: string, details?: unknown): RNFSError;
export declare function preconditionFailed(message?: string, details?: unknown): RNFSError;
export declare function tooLarge(message?: string, details?: unknown): RNFSError;
export declare function readOnly(message?: string, details?: unknown): RNFSError;
export declare function notImplemented(message?: string, details?: unknown): RNFSError;
export declare function aborted(message?: string, details?: unknown): RNFSError;
export declare function deadlineExceeded(message?: string, details?: unknown): RNFSError;
export declare function admissionRejected(message?: string, details?: unknown): RNFSError;
export declare function normalizeError(error: unknown, defaults?: Record<string, unknown>): RNFSError;
export declare function serializeRNFSError(error: unknown, options?: Record<string, unknown>): Record<string, unknown>;

export interface ParsedURI { raw: string; scheme: string; mount: string; path: string; }
export declare function parseURI(uri: string, options?: Record<string, unknown>): ParsedURI;
export declare function buildURI(value: Partial<ParsedURI>): string;
export declare function uriResource(value: ParsedURI | string): string;

export declare const StorageCapability: Readonly<Record<string, string>>;
export declare const DRIVER_CAPABILITY_CONTRACT_VERSION: 1;
export declare class ReadonlyCapabilitySet extends Set<string> {}
export declare function normalizeCapability(value: unknown): string;
export declare function normalizeCapabilities(values?: Iterable<string> | string[]): Set<string>;
export declare function normalizeCapabilityDetails(capabilities: Iterable<string>, details?: Record<string, unknown>, defaults?: Record<string, unknown>): Readonly<Record<string, DriverCapabilityDescription>>;
export declare function capabilitySnapshot(driver: BaseDriver | Record<string, unknown>): DriverCapabilitySnapshot;
export declare function driverSupports(driver: BaseDriver | Record<string, unknown>, capability: string): boolean;
export declare function assertDriverCapability(driver: BaseDriver | Record<string, unknown>, capability: string, context?: Record<string, unknown>): true;
export declare function isMutationCapability(capability: string): boolean;

export declare const DeliveryState: Readonly<Record<string, string>>;
export declare function deliveryRank(state: string): number;
export declare function deliveryWasAttempted(value: string | { delivery?: string }): boolean;
export declare function deliveryMayHaveCommitted(value: string | { delivery?: string }): boolean;
export declare function monotonicDelivery(current: string, next: string): string;
export declare function withDelivery<T extends Error>(error: T, delivery: string, details?: Record<string, unknown> | null): T;

export declare const RNFS_OPERATION_CONTEXT: unique symbol;
export declare class OperationDeadline {
  constructor(options?: { startedAt?: number; deadlineAt?: number; timeoutMs?: number; signal?: AbortSignal; signals?: AbortSignal[] });
  readonly startedAt: number;
  readonly deadlineAt: number | null;
  readonly signal: AbortSignal;
  static from(options?: OperationDeadline | ConstructorParameters<typeof OperationDeadline>[0]): OperationDeadline;
  link(signal: AbortSignal): this;
  remainingMs(): number;
  throwIfAborted(phase?: string | null): void;
  phaseOptions(phase: string, options?: Record<string, unknown>): Record<string, unknown>;
  abort(reason?: unknown): void;
  dispose(): void;
}
export declare function abortableSleep(ms: number, options?: { deadline?: OperationDeadline; signal?: AbortSignal; timeoutMs?: number; phase?: string }): Promise<void>;

export declare class OperationContext {
  constructor(input?: Record<string, unknown>, defaults?: Record<string, unknown>);
  readonly operationId: string;
  readonly parentOperationId: string | null;
  readonly rootOperationId: string;
  readonly correlationId: string;
  readonly requestId: string | null;
  readonly operation: string;
  readonly subject: unknown;
  mount: string | null;
  readonly tenantId: string | null;
  readonly principalId: string | null;
  readonly idempotencyKey: string | null;
  readonly signal: AbortSignal;
  readonly deadline: OperationDeadline;
  delivery: string;
  outcome: string;
  bytesTransferred: number;
  child(input?: Record<string, unknown>): OperationContext;
  markDelivery(state: string): string;
  admitted(waitedMs?: number): this;
  executing(): this;
  addBytes(bytes: number): number;
  succeed(): this;
  fail(error: unknown): this;
  toJSON(options?: { includeSubject?: boolean }): Record<string, unknown>;
  close(): void;
}
export declare function getOperationContext(value: unknown): OperationContext | null;
export declare function withOperationContext<T extends object>(base: T, operation: OperationContext): T & { operationContext: OperationContext };

export interface AdmissionOptions { maxConcurrent?: number; maxQueue?: number; maxQueued?: number; maxInFlightBytes?: number | string; maxQueuedBytes?: number | string; defaultReservationBytes?: number | string; }
export declare class AdmissionLease { readonly bytes: number; readonly weight: number; readonly waitedMs: number; release(): boolean; }
export declare class AdmissionController {
  constructor(options?: AdmissionOptions);
  acquire(operation: OperationContext, options?: { weight?: number; bytes?: number; signal?: AbortSignal }): Promise<AdmissionLease>;
  snapshot(): Record<string, unknown>;
  close(error?: Error | null): void;
}
export interface ExecutorSnapshot { closed: boolean; active: readonly Record<string, unknown>[]; admission: Record<string, unknown>; history: readonly Record<string, unknown>[]; }
export declare class OperationExecutor {
  constructor(options?: AdmissionOptions & Record<string, unknown>);
  execute<T>(spec: { name: string; subject?: unknown; mount?: string; mutation?: boolean; streamResult?: boolean; bytes?: number; options?: OperationOptions; context?: OperationCallContext; run(context: { operation: OperationContext; context: OperationCallContext; signal: AbortSignal; deadline: OperationDeadline }): MaybePromise<T> }): Promise<T>;
  snapshot(options?: { includeSubjects?: boolean }): ExecutorSnapshot;
  close(options?: { abortActive?: boolean }): Promise<ExecutorSnapshot>;
}

export declare class BaseDriver {
  constructor(options?: Record<string, unknown>);
  readonly name: string;
  readOnly: boolean;
  readonly capabilities: ReadonlySet<string>;
  readonly capabilityDetails: Readonly<Record<string, DriverCapabilityDescription>>;
  supports(capability: string): boolean;
  describeCapabilities(): DriverCapabilitySnapshot;
  boot(options?: Record<string, unknown>): Promise<unknown>;
  init(options?: Record<string, unknown>): Promise<unknown>;
  close(options?: Record<string, unknown>): Promise<unknown>;
  healthCheck(options?: Record<string, unknown>): Promise<Record<string, unknown>>;
}
export declare class LocalDriver extends BaseDriver { constructor(options: DriverConfig & { root: string }); }
export declare class MemoryDriver extends BaseDriver { constructor(options?: DriverConfig); }
export declare class S3Driver extends BaseDriver { constructor(options: DriverConfig); }
export declare class S3CompatibleDriver extends S3Driver { constructor(options: DriverConfig); }
export declare class GCSDriver extends BaseDriver { constructor(options: DriverConfig); }
export declare class AzureBlobDriver extends BaseDriver { constructor(options: DriverConfig); }
export declare class WebDAVDriver extends BaseDriver { constructor(options: DriverConfig); }
export declare class HttpReadOnlyDriver extends BaseDriver { constructor(options: DriverConfig); }
export declare class DigitalOceanSpacesDriver extends S3CompatibleDriver {}
export declare class CloudflareR2Driver extends S3CompatibleDriver {}
export declare class WasabiDriver extends S3CompatibleDriver {}
export declare class BackblazeB2Driver extends S3CompatibleDriver {}
export declare class LinodeObjectStorageDriver extends S3CompatibleDriver {}
export declare class VultrObjectStorageDriver extends S3CompatibleDriver {}
export declare class ScalewayObjectStorageDriver extends S3CompatibleDriver {}
export declare class MinioDriver extends S3CompatibleDriver {}
export declare class CephObjectStorageDriver extends S3CompatibleDriver {}
export declare const DRIVER_ALIASES: Readonly<Record<string, string>>;
export declare const DRIVER_FACTORIES: Readonly<Record<string, (config: DriverConfig, fs?: RNFS) => BaseDriver>>;
export declare function resolveS3CompatibleProvider(value: string): Record<string, unknown>;
export declare function normalizeS3CompatibleOptions(options: DriverConfig): DriverConfig;
export declare function createS3CompatibleDriver(options: DriverConfig): S3CompatibleDriver;

export declare class MemoryMetadata implements MetadataAdapter {
  constructor(options?: Record<string, unknown>);
  upsert(record: MetadataRecord, options?: { expectedRevision?: number }): Promise<MetadataRecord>;
  getByURI(uri: string, options?: Record<string, unknown>): Promise<MetadataRecord | null>;
  getManyByURI(uris?: string[], options?: Record<string, unknown>): Promise<(MetadataRecord | null)[]>;
  removeByURI(uri: string, options?: { expectedRevision?: number }): Promise<boolean>;
  search(filter?: Record<string, unknown>, options?: Record<string, unknown>): Promise<MetadataRecord[]>;
  searchPage(filter?: Record<string, unknown>, options?: Record<string, unknown>): Promise<SearchPage>;
  count(filter?: Record<string, unknown>): Promise<number>;
  upsertMany(records?: MetadataRecord[], options?: Record<string, unknown>): Promise<MetadataRecord[]>;
  removeManyByURI(uris?: string[], options?: Record<string, unknown>): Promise<number>;
  ensureIndexes(): Promise<Record<string, unknown>>;
  health(): Promise<Record<string, unknown>>;
  close(): Promise<void>;
}
export declare class RawMongoMetadata extends MemoryMetadata { constructor(options: { client: unknown; database?: string; collection?: string; [key: string]: unknown }); }

export declare class PolicyEngine {
  constructor(config?: Record<string, unknown>);
  authorize(request: Record<string, unknown>): Promise<boolean>;
  check(request: Record<string, unknown>): Promise<boolean>;
}
export declare class NetworkPolicy {
  constructor(options?: Record<string, unknown>);
  authorize(input: string | URL): Promise<{ url: URL; host: string; address: string; family: number; addresses: readonly { address: string; family: number }[]; lookup(hostname: string, options: unknown, callback: (error: Error | null, address: string, family: number) => void): void }>;
  snapshot(): Record<string, unknown>;
}
export declare function isPrivateNetworkAddress(address: string): boolean;

export interface MetricsOptions { historyLimit?: number; maxSeries?: number; allowedLabels?: Iterable<string>; }
export interface MetricsSnapshot { counters: Record<string, number>; gauges: Record<string, number>; histograms: Record<string, Record<string, number>>; series: number; maxSeries: number; droppedSeries: number; }
export declare class Metrics {
  constructor(options?: MetricsOptions);
  inc(name: string, by?: number, labels?: Record<string, unknown> | null): boolean;
  gauge(name: string, value: number, labels?: Record<string, unknown> | null): boolean;
  observe(name: string, value: number, labels?: Record<string, unknown> | null): boolean;
  time<T>(name: string, fn: () => MaybePromise<T>, labels?: Record<string, unknown> | null): Promise<T>;
  snapshot(): MetricsSnapshot;
  prometheus(options?: { prefix?: string }): string;
  reset(): void;
}
export interface AuditLoggerOptions { dir?: string; enabled?: boolean; maxQueueItems?: number; maxQueueBytes?: number | string; maxEventBytes?: number | string; overflow?: 'reject' | 'drop' | 'drop-oldest'; failurePolicy?: 'isolate' | 'error'; fsync?: boolean; [key: string]: unknown; }
export declare class AuditLogger {
  constructor(options?: AuditLoggerOptions);
  init(): Promise<this>;
  append(event: Record<string, unknown>): Promise<string | null>;
  flush(): Promise<void>;
  close(): Promise<void>;
  snapshot(): Record<string, unknown>;
  verify(): Promise<Record<string, unknown>>;
}

export interface ReconciliationRecord { id: string; state: string; operationId?: string; reason?: string; createdAt?: string; updatedAt?: string; [key: string]: unknown; }
export declare class ReconciliationRegistry {
  constructor(options?: Record<string, unknown>);
  record(input: Record<string, unknown>): Promise<ReconciliationRecord>;
  get(id: string): Promise<ReconciliationRecord | null>;
  list(options?: Record<string, unknown>): Promise<readonly ReconciliationRecord[]>;
  resolve(id: string, resolution?: Record<string, unknown>): Promise<ReconciliationRecord | null>;
  count(options?: Record<string, unknown>): Promise<number>;
  health(): Promise<Record<string, unknown>>;
  close(): Promise<void>;
}

export declare class RawNodeStorageDisk {
  readonly name: string;
  uri(path?: string): string;
  read(path: string, options?: OperationOptions, context?: OperationCallContext): Promise<ReadableLike>;
  get(path: string, options?: OperationOptions, context?: OperationCallContext): Promise<ReadableLike>;
  write(path: string, input: StorageInput, options?: OperationOptions, context?: OperationCallContext): Promise<WriteResult>;
  put(path: string, input: StorageInput, options?: OperationOptions, context?: OperationCallContext): Promise<WriteResult>;
  append(path: string, input: StorageInput, options?: OperationOptions, context?: OperationCallContext): Promise<WriteResult>;
  remove(path: string, options?: OperationOptions, context?: OperationCallContext): Promise<unknown>;
  delete(path: string, options?: OperationOptions, context?: OperationCallContext): Promise<unknown>;
  mkdir(path?: string, options?: OperationOptions, context?: OperationCallContext): Promise<unknown>;
  exists(path: string, options?: OperationOptions, context?: OperationCallContext): Promise<boolean>;
  stat(path: string, options?: OperationOptions, context?: OperationCallContext): Promise<Record<string, unknown>>;
  list(path?: string, options?: OperationOptions, context?: OperationCallContext): Promise<ListResult>;
  presign(path: string, options?: OperationOptions, context?: OperationCallContext): Promise<unknown>;
  temporaryUrl(path: string, options?: OperationOptions, context?: OperationCallContext): Promise<unknown>;
  setMetadata(path: string, metadata: Record<string, unknown>, options?: OperationOptions, context?: OperationCallContext): Promise<MetadataRecord>;
  getMetadata(path: string, options?: OperationOptions, context?: OperationCallContext): Promise<MetadataRecord | null>;
  copy(source: string, destination: string, options?: OperationOptions, context?: OperationCallContext): Promise<MoveResult>;
  move(source: string, destination: string, options?: OperationOptions, context?: OperationCallContext): Promise<MoveResult>;
  verify(path: string, options?: OperationOptions, context?: OperationCallContext): Promise<VerificationResult>;
  getBuffer(path: string, options: OperationOptions & { maxBytes: number }, context?: OperationCallContext): Promise<Uint8Array>;
  getText(path: string, options: OperationOptions & { maxBytes: number; encoding?: string }, context?: OperationCallContext): Promise<string>;
  capabilities(): DriverCapabilitySnapshot;
}
export declare class RawNodeTenantStorageManager { readonly tenantId: string; readonly rawTenantId: string; readonly prefix: string; disk(name?: string): RawNodeStorageDisk; }
export declare class RawNodeStorageManager {
  engine(): RNFS;
  config(): RNFSConfig;
  defaultDisk(): string;
  mountUri(name: string, path?: string): string;
  disk(name?: string): RawNodeStorageDisk;
  forTenant(tenantId: string, options?: Record<string, unknown>): RawNodeTenantStorageManager;
  read(uri: string, options?: OperationOptions, context?: OperationCallContext): Promise<ReadableLike>;
  get(uri: string, options?: OperationOptions, context?: OperationCallContext): Promise<ReadableLike>;
  write(uri: string, input: StorageInput, options?: OperationOptions, context?: OperationCallContext): Promise<WriteResult>;
  put(uri: string, input: StorageInput, options?: OperationOptions, context?: OperationCallContext): Promise<WriteResult>;
  append(uri: string, input: StorageInput, options?: OperationOptions, context?: OperationCallContext): Promise<WriteResult>;
  copy(source: string, destination: string, options?: OperationOptions, context?: OperationCallContext): Promise<MoveResult>;
  move(source: string, destination: string, options?: OperationOptions, context?: OperationCallContext): Promise<MoveResult>;
  remove(uri: string, options?: OperationOptions, context?: OperationCallContext): Promise<unknown>;
  delete(uri: string, options?: OperationOptions, context?: OperationCallContext): Promise<unknown>;
  mkdir(uri: string, options?: OperationOptions, context?: OperationCallContext): Promise<unknown>;
  exists(uri: string, options?: OperationOptions, context?: OperationCallContext): Promise<boolean>;
  stat(uri: string, options?: OperationOptions, context?: OperationCallContext): Promise<Record<string, unknown>>;
  list(uri: string, options?: OperationOptions, context?: OperationCallContext): Promise<ListResult>;
  presign(uri: string, options?: OperationOptions, context?: OperationCallContext): Promise<unknown>;
  temporaryUrl(uri: string, options?: OperationOptions, context?: OperationCallContext): Promise<unknown>;
  setMetadata(uri: string, metadata: Record<string, unknown>, options?: OperationOptions, context?: OperationCallContext): Promise<MetadataRecord>;
  getMetadata(uri: string, options?: OperationOptions, context?: OperationCallContext): Promise<MetadataRecord | null>;
  search(filter?: Record<string, unknown>, options?: OperationOptions, context?: OperationCallContext): Promise<MetadataRecord[] | SearchPage>;
  searchPage(filter?: Record<string, unknown>, options?: OperationOptions, context?: OperationCallContext): Promise<SearchPage>;
  verify(uri: string, options?: OperationOptions, context?: OperationCallContext): Promise<VerificationResult>;
  getBuffer(uri: string, options: OperationOptions & { maxBytes: number }, context?: OperationCallContext): Promise<Uint8Array>;
  getText(uri: string, options: OperationOptions & { maxBytes: number; encoding?: string }, context?: OperationCallContext): Promise<string>;
  capabilities(name?: string | null): DriverCapabilitySnapshot | Record<string, DriverCapabilitySnapshot>;
  execution(options?: Record<string, unknown>): ExecutorSnapshot;
  reconciliation(options?: Record<string, unknown>): Promise<readonly ReconciliationRecord[]>;
  metrics(): MetricsSnapshot;
  health(options?: Record<string, unknown>): Promise<Record<string, unknown>>;
}

export interface ApplicationLike { resolve(key: string): unknown; singleton?(key: string, factory: (...args: any[]) => unknown): unknown; container?: unknown; [key: string]: unknown; }
export declare class RNFSServiceProvider {
  static dependencies: string[];
  static priority: number;
  static provides: string[];
  constructor(app: ApplicationLike);
  register(): void;
  init(): Promise<void>;
  boot(context?: { startBackground?: boolean }): Promise<void>;
  teardown(): Promise<void>;
  config(): RNFSConfig;
  fs(): RNFS;
  storage(): RawNodeStorageManager;
  mountUri(mountName: string, objectPath?: string): string;
  metrics(): MetricsSnapshot;
  prometheus(options?: { prefix?: string }): string;
  health(options?: Record<string, unknown>): Promise<Record<string, unknown>>;
}
export { RNFSServiceProvider as FileSystemServiceProvider };

export declare const Storage: RawNodeStorageManager;
export declare const Files: RawNodeStorageManager;
export declare const FileSystem: RNFS;
export declare function setFilesystemFacadeApplication(app: ApplicationLike): ApplicationLike;
export declare function clearFilesystemFacadeApplication(app?: ApplicationLike | null): void;

export declare function parseBytes(value: unknown, fallback?: number): number;
export declare function formatBytes(value: number): string;
```

## Change 66: `src/fs/types/metadata.d.ts`

**File**: `src/fs/types/metadata.d.ts`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```ts
export { MemoryMetadata, RawMongoMetadata, ReconciliationRegistry } from './index.js';
export type { MetadataAdapter, MetadataRecord, SearchPage, ReconciliationRecord } from './index.js';
```

## Change 67: `src/fs/types/observability.d.ts`

**File**: `src/fs/types/observability.d.ts`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```ts
export { Metrics, AuditLogger } from './index.js';
export type { MetricsOptions, MetricsSnapshot, AuditLoggerOptions } from './index.js';
```

## Change 68: `src/fs/types/operation.d.ts`

**File**: `src/fs/types/operation.d.ts`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```ts
export { DeliveryState, deliveryRank, deliveryWasAttempted, deliveryMayHaveCommitted, monotonicDelivery, withDelivery, RNFS_OPERATION_CONTEXT, OperationDeadline, abortableSleep, OperationContext, getOperationContext, withOperationContext, AdmissionLease, AdmissionController, OperationExecutor } from './index.js';
export type { AdmissionOptions, ExecutorSnapshot, OperationOptions, OperationCallContext } from './index.js';
```

## Change 69: `src/fs/types/provider.d.ts`

**File**: `src/fs/types/provider.d.ts`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```ts
export { RNFSServiceProvider as default, RNFSServiceProvider, FileSystemServiceProvider, RawNodeStorageManager, RawNodeStorageDisk, RawNodeTenantStorageManager } from './index.js';
```

## Change 70: `src/fs/types/security.d.ts`

**File**: `src/fs/types/security.d.ts`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```ts
export { PolicyEngine, NetworkPolicy, isPrivateNetworkAddress, RNFSSecurityError, RNFSIntegrityError } from './index.js';
export type { AuthContext, KeyResolver, KeyResolution } from './index.js';
```

## Change 71: `src/fs/types/testing.d.ts`

**File**: `src/fs/types/testing.d.ts`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```ts
import type { BaseDriver, OperationOptions, RNFS, RNFSConfig, ReadableLike, StorageInput } from './index.js';
export declare function createTestRNFS(options?: RNFSConfig): RNFS;
export declare function collectStream(stream: ReadableLike, options: { maxBytes: number; signal?: AbortSignal }): Promise<Uint8Array>;
export declare function readableFrom(value: StorageInput): ReadableLike;
export interface FaultRule { delayMs?: number; failAt?: number | number[]; afterCalls?: number; always?: boolean; phase?: 'before' | 'after'; code?: string; message?: string; status?: number; retryable?: boolean; details?: Record<string, unknown>; transform?(value: unknown, context: Record<string, unknown>): unknown; }
export declare class FaultInjectionDriver extends BaseDriver { constructor(driver: BaseDriver, plan?: Record<string, number | FaultRule>); readonly driver: BaseDriver; count(operation: string): number; reset(): this; }
```

## Change 72: `src/fs/tools/build-manifest.mjs`

**File**: `src/fs/tools/build-manifest.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
#!/usr/bin/env node
'use strict';

import { createHash } from 'node:crypto';
import { readFile, readdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';

const root = process.cwd();
const output = path.join(root, 'MANIFEST.json');
const ignored = new Set(['node_modules', '.git', 'coverage', 'MANIFEST.json', '.rawnode']);
const packageJson = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));

async function collect(absolute, files) {
  const info = await stat(absolute);
  if (info.isFile()) { if (!ignored.has(path.basename(absolute))) files.add(absolute); return; }
  if (!info.isDirectory()) return;
  const entries = await readdir(absolute, { withFileTypes: true });
  entries.sort((left, right) => left.name.localeCompare(right.name));
  for (const entry of entries) {
    if (ignored.has(entry.name)) continue;
    await collect(path.join(absolute, entry.name), files);
  }
}

const files = new Set([path.join(root, 'package.json')]);
for (const declared of packageJson.files || []) {
  const absolute = path.resolve(root, declared);
  try { await collect(absolute, files); }
  catch (error) { if (error?.code === 'ENOENT') throw new Error(`Declared package file does not exist: ${declared}`); throw error; }
}
const entries = [];
let totalBytes = 0;
for (const absolute of [...files].sort()) {
  const data = await readFile(absolute);
  const info = await stat(absolute);
  totalBytes += data.length;
  entries.push({
    path: path.relative(root, absolute).split(path.sep).join('/'),
    bytes: data.length,
    mode: `0${(info.mode & 0o777).toString(8)}`,
    sha256: createHash('sha256').update(data).digest('hex'),
  });
}
const manifest = {
  schemaVersion: 1,
  scope: 'npm-distribution',
  generatedAt: new Date().toISOString(),
  package: { name: packageJson.name, version: packageJson.version },
  fileCount: entries.length,
  totalBytes,
  hashAlgorithm: 'sha256',
  files: entries,
};
await writeFile(output, `${JSON.stringify(manifest, null, 2)}\n`, { mode: 0o644 });
process.stdout.write(`Manifest written: ${entries.length} files, ${totalBytes} bytes\n`);
```

## Change 73: `src/fs/tools/check-compatibility.mjs`

**File**: `src/fs/tools/check-compatibility.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
#!/usr/bin/env node
'use strict';

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as FS from '../src/fs/index.js';

const manifest = JSON.parse(await readFile(new URL('../contracts/v2-public-manifest.json', import.meta.url), 'utf8'));
for (const symbol of manifest.rootExports) assert.ok(symbol in FS, `Missing public export: ${symbol}`);
for (const signature of manifest.classes.RNFS) {
  const name = signature.slice(0, signature.indexOf('('));
  if (name === 'constructor') continue;
  assert.equal(typeof FS.RNFS.prototype[name], 'function', `RNFS.${name} is missing`);
}
for (const [alias, canonical] of Object.entries(manifest.driverAliases)) {
  assert.equal(FS.DRIVER_ALIASES[alias], canonical, `Driver alias changed: ${alias}`);
}

const fs = FS.createRNFS({
  audit: { enabled: false },
  mounts: { memory: { driver: 'memory', maxBytes: '1mb' } },
});
try {
  const written = await fs.write('memory://memory/compat.txt', 'compatibility');
  assert.equal(typeof written.hashes.sha256, 'string');
  assert.equal(await fs.getText('memory://memory/compat.txt', { maxBytes: 1024 }), 'compatibility');
  const list = await fs.list('memory://memory/');
  assert.ok(Array.isArray(list.items));
  await fs.copy('memory://memory/compat.txt', 'memory://memory/copied.txt');
  const moved = await fs.move('memory://memory/copied.txt', 'memory://memory/moved.txt');
  assert.equal(moved.copied, true);
  assert.equal(moved.sourceDeleted, true);
  assert.equal(await fs.exists('memory://memory/moved.txt'), true);
  assert.equal(typeof fs.snapshotMetrics().counters, 'object');
} finally { await fs.close(); }
process.stdout.write(`Compatibility verified across ${manifest.rootExports.length} exports, ${manifest.classes.RNFS.length} RNFS methods, and ${Object.keys(manifest.driverAliases).length} driver aliases.\n`);
```

## Change 74: `src/fs/tools/check-exports.mjs`

**File**: `src/fs/tools/check-exports.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
#!/usr/bin/env node
'use strict';

import { access, readFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
const failures = [];
let imported = 0;
for (const [subpath, definition] of Object.entries(pkg.exports || {})) {
  if (subpath === './package.json') {
    try { await access(path.resolve(root, definition)); } catch { failures.push(`${subpath}: missing ${definition}`); }
    continue;
  }
  const target = typeof definition === 'string' ? definition : definition?.import;
  const types = typeof definition === 'object' ? definition?.types : null;
  if (!target) { failures.push(`${subpath}: import target missing`); continue; }
  try { await access(path.resolve(root, target)); await import(pathToFileURL(path.resolve(root, target)).href); imported++; }
  catch (error) { failures.push(`${subpath} -> ${target}: ${error?.message || error}`); }
  if (types) try { await access(path.resolve(root, types)); } catch { failures.push(`${subpath}: declaration missing ${types}`); }
}

const rootModule = await import(pathToFileURL(path.join(root, 'src/fs/index.js')).href);
for (const symbol of [
  'RNFS', 'createRNFS', 'RNFSServiceProvider', 'FileSystemServiceProvider', 'Storage', 'Files', 'FileSystem',
  'PolicyEngine', 'NetworkPolicy', 'Metrics', 'AuditLogger', 'MemoryMetadata', 'RawMongoMetadata',
  'BaseDriver', 'LocalDriver', 'MemoryDriver', 'S3Driver', 'GCSDriver', 'AzureBlobDriver', 'WebDAVDriver',
  'OperationContext', 'OperationExecutor', 'AdmissionController', 'StorageCapability', 'ReconciliationRegistry',
]) if (!(symbol in rootModule)) failures.push(`root export missing: ${symbol}`);
if (typeof rootModule.default !== 'function') failures.push('root default export must be createRNFS-compatible');

if (failures.length) {
  failures.forEach((failure) => process.stderr.write(`${failure}\n`));
  process.exitCode = 1;
} else process.stdout.write(`Validated ${imported} JavaScript export targets and ${Object.keys(pkg.exports || {}).length} package entries: OK\n`);
```

## Change 75: `src/fs/tools/check-source.mjs`

**File**: `src/fs/tools/check-source.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
#!/usr/bin/env node
'use strict';

import { access, readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';

const root = process.cwd();
const scanRoots = ['src', 'config', 'bin', 'benchmarks', 'tools'];
const ignored = new Set(['node_modules', '.git', 'coverage', '.rawnode']);
const extensions = new Set(['.js', '.mjs', '.cjs']);
const importPattern = /(?:\bimport\s*(?:[^'"()]*?\sfrom\s*)?|\bexport\s+[^'"]*?\sfrom\s*|\bimport\s*\()\s*['"]([^'"]+)['"]/g;

async function walk(directory, output = []) {
  let entries;
  try { entries = await readdir(directory, { withFileTypes: true }); }
  catch (error) { if (error.code === 'ENOENT') return output; throw error; }
  for (const entry of entries) {
    if (ignored.has(entry.name)) continue;
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) await walk(absolute, output);
    else if (entry.isFile() && extensions.has(path.extname(entry.name))) output.push(absolute);
  }
  return output;
}

function syntax(file) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ['--check', file], { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.once('close', (code) => resolve({ file, code, stderr }));
  });
}

async function exists(file) { try { await access(file); return true; } catch { return false; } }
async function resolveRelative(importer, specifier) {
  if (!specifier.startsWith('.')) return true;
  const base = path.resolve(path.dirname(importer), specifier);
  const candidates = path.extname(base)
    ? [base]
    : [base, `${base}.js`, `${base}.mjs`, `${base}.cjs`, path.join(base, 'index.js'), path.join(base, 'index.mjs')];
  for (const candidate of candidates) if (await exists(candidate)) return true;
  return false;
}

const files = [];
for (const directory of scanRoots) await walk(path.join(root, directory), files);
files.sort();
const failures = [];
let cursor = 0;
const concurrency = Math.max(1, Math.min(8, Number(process.env.CHECK_CONCURRENCY) || 4));
await Promise.all(Array.from({ length: concurrency }, async () => {
  while (cursor < files.length) {
    const result = await syntax(files[cursor++]);
    if (result.code !== 0) failures.push({ type: 'syntax', ...result });
  }
}));

for (const file of files) {
  const source = await readFile(file, 'utf8');
  importPattern.lastIndex = 0;
  for (let match; (match = importPattern.exec(source));) {
    if (!(await resolveRelative(file, match[1]))) failures.push({ type: 'import', file, specifier: match[1] });
  }
}

if (failures.length) {
  for (const failure of failures) {
    process.stderr.write(`${failure.type}: ${path.relative(root, failure.file)}${failure.specifier ? ` -> ${failure.specifier}` : ''}\n${failure.stderr || ''}`);
  }
  process.exitCode = 1;
} else process.stdout.write(`Checked ${files.length} JavaScript files and all relative imports: OK\n`);
```

## Change 76: `src/fs/tools/check-types.mjs`

**File**: `src/fs/tools/check-types.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
#!/usr/bin/env node
'use strict';
import { spawn } from 'node:child_process';
const child = spawn(process.env.TSC || 'tsc', ['-p', 'tsconfig.types.json'], { stdio: 'inherit', shell: process.platform === 'win32' });
child.once('error', (error) => { process.stderr.write(`${error.message}\n`); process.exitCode = 1; });
child.once('close', (code) => { process.exitCode = code ?? 1; });
```

## Change 77: `src/fs/tools/check-zero-deps.mjs`

**File**: `src/fs/tools/check-zero-deps.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
#!/usr/bin/env node
'use strict';
import { readFile } from 'node:fs/promises';
const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
const fields = ['dependencies', 'optionalDependencies', 'peerDependencies'];
const violations = fields.filter((field) => pkg[field] && Object.keys(pkg[field]).length > 0);
if (violations.length) {
  process.stderr.write(`Zero-dependency contract violated by: ${violations.join(', ')}\n`);
  process.exitCode = 2;
} else process.stdout.write('Zero-dependency contract: OK\n');
```

## Change 78: `src/fs/tools/run-tests.mjs`

**File**: `src/fs/tools/run-tests.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
#!/usr/bin/env node
'use strict';
import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
const root = process.cwd();
const files = [];
async function collect(directory) {
  let entries;
  try { entries = await readdir(directory, { withFileTypes: true }); }
  catch (error) { if (error.code === 'ENOENT') return; throw error; }
  for (const entry of entries) {
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) await collect(absolute);
    else if (entry.isFile() && entry.name.endsWith('.test.js')) files.push(absolute);
  }
}
await collect(path.join(root, 'tests'));
files.sort();
if (!files.length) throw new Error('No RNFS tests discovered.');
const child = spawn(process.execPath, ['--test', ...files], { stdio: 'inherit' });
child.once('error', (error) => { process.stderr.write(`${error.stack || error}\n`); process.exitCode = 1; });
child.once('close', (code, signal) => { if (signal) process.kill(process.pid, signal); else process.exitCode = code ?? 1; });
```

## Change 79: `src/fs/benchmarks/run.mjs`

**File**: `src/fs/benchmarks/run.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
#!/usr/bin/env node
'use strict';

import { performance, monitorEventLoopDelay } from 'node:perf_hooks';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createRNFS } from '../src/fs/index.js';

const args = Object.fromEntries(process.argv.slice(2).filter((value) => value.startsWith('--')).map((value) => {
  const equal = value.indexOf('=');
  return equal === -1 ? [value.slice(2), true] : [value.slice(2, equal), value.slice(equal + 1)];
}));
const memoryIterations = boundedInt(args.memory, 5000, 10, 1000000);
const localIterations = boundedInt(args.local, 500, 10, 100000);
const payloadBytes = boundedInt(args.bytes, 1024, 1, 16 * 1024 * 1024);
const samples = boundedInt(args.samples, 5, 1, 30);
const payload = Buffer.alloc(payloadBytes, 0x61);
const eventLoop = monitorEventLoopDelay({ resolution: 10 });
eventLoop.enable();

const temporary = await mkdtemp(path.join(os.tmpdir(), 'rnfs-bench-'));
try {
  const results = [];
  results.push(await sample('map.set/get', samples, async () => {
    const map = new Map();
    for (let index = 0; index < memoryIterations; index++) map.set(`k${index}`, Buffer.from(payload));
    let bytes = 0;
    for (let index = 0; index < memoryIterations; index++) bytes += map.get(`k${index}`).length;
    return { operations: memoryIterations * 2, bytes };
  }));

  results.push(await sample('rnfs.memory.write/read', samples, async () => {
    const fs = createRNFS({
      audit: { enabled: false },
      metrics: { maxSeries: 64, historyLimit: 64 },
      execution: { maxConcurrent: 64, maxQueued: 1024, defaultTimeoutMs: 30000 },
      mounts: { memory: { driver: 'memory', maxBytes: payloadBytes * 2, maxTotalBytes: payloadBytes * memoryIterations * 2 } },
    });
    let bytes = 0;
    try {
      for (let index = 0; index < memoryIterations; index++) await fs.write(`memory://memory/k${index}`, payload, { contentLength: payload.length });
      for (let index = 0; index < memoryIterations; index++) {
        const stream = await fs.read(`memory://memory/k${index}`);
        for await (const chunk of stream) bytes += chunk.length;
      }
    } finally { await fs.close(); }
    return { operations: memoryIterations * 2, bytes };
  }));

  results.push(await sample('node.fs.write/read', samples, async () => {
    const directory = path.join(temporary, `node-${Date.now()}-${Math.random().toString(16).slice(2)}`);
    await import('node:fs/promises').then(({ mkdir }) => mkdir(directory, { recursive: true }));
    let bytes = 0;
    try {
      for (let index = 0; index < localIterations; index++) await writeFile(path.join(directory, `k${index}`), payload);
      for (let index = 0; index < localIterations; index++) bytes += (await readFile(path.join(directory, `k${index}`))).length;
    } finally { await rm(directory, { recursive: true, force: true }); }
    return { operations: localIterations * 2, bytes };
  }));

  results.push(await sample('rnfs.local.write/read', samples, async () => {
    const directory = path.join(temporary, `rnfs-${Date.now()}-${Math.random().toString(16).slice(2)}`);
    const fs = createRNFS({
      audit: { enabled: false },
      metrics: { maxSeries: 64, historyLimit: 64 },
      execution: { maxConcurrent: 32, maxQueued: 512, defaultTimeoutMs: 30000 },
      mounts: { local: { driver: 'local', root: directory, fsync: args.fsync !== 'false' } },
    });
    let bytes = 0;
    try {
      for (let index = 0; index < localIterations; index++) await fs.write(`local://local/k${index}`, payload, { contentLength: payload.length });
      for (let index = 0; index < localIterations; index++) {
        const stream = await fs.read(`local://local/k${index}`);
        for await (const chunk of stream) bytes += chunk.length;
      }
    } finally { await fs.close(); await rm(directory, { recursive: true, force: true }); }
    return { operations: localIterations * 2, bytes };
  }));

  eventLoop.disable();
  const report = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    runtime: { node: process.version, platform: process.platform, arch: process.arch, cpus: os.cpus().length },
    parameters: { memoryIterations, localIterations, payloadBytes, samples, localFsync: args.fsync !== 'false' },
    eventLoopDelayMs: {
      min: finite(eventLoop.min / 1e6),
      mean: finite(eventLoop.mean / 1e6),
      max: finite(eventLoop.max / 1e6),
      p95: finite(eventLoop.percentile(95) / 1e6),
      p99: finite(eventLoop.percentile(99) / 1e6),
    },
    results,
    notes: [
      'Results are process-local microbenchmarks, not cloud-provider benchmarks.',
      'Node fs and RNFS local runs use the same payload and operation counts; RNFS includes URI, policy, hashing, metadata, admission, and lifecycle work.',
      'The direct Node fs baseline does not compute hashes or persist RNFS metadata and therefore is not feature-equivalent.',
      'Re-run on deployment hardware before making performance claims.',
    ],
  };
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
} finally {
  eventLoop.disable();
  await rm(temporary, { recursive: true, force: true });
}

async function sample(name, count, fn) {
  const measurements = [];
  for (let index = 0; index < count; index++) {
    if (globalThis.gc) globalThis.gc();
    const started = performance.now();
    const result = await fn();
    const durationMs = performance.now() - started;
    measurements.push({ durationMs, ...result, operationsPerSecond: result.operations / durationMs * 1000, mibPerSecond: result.bytes / 1024 / 1024 / (durationMs / 1000) });
  }
  const durations = measurements.map((entry) => entry.durationMs).sort((a, b) => a - b);
  const rates = measurements.map((entry) => entry.operationsPerSecond).sort((a, b) => a - b);
  return {
    name,
    samples: count,
    durationMs: summary(durations),
    operationsPerSecond: summary(rates),
    mibPerSecond: summary(measurements.map((entry) => entry.mibPerSecond).sort((a, b) => a - b)),
    operationsPerSample: measurements[0]?.operations || 0,
    bytesPerSample: measurements[0]?.bytes || 0,
  };
}
function summary(values) {
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  return { min: finite(values[0]), median: finite(values[Math.floor(values.length / 2)]), mean: finite(mean), max: finite(values.at(-1)) };
}
function finite(value) { return Number.isFinite(value) ? Number(value.toFixed(3)) : null; }
function boundedInt(value, fallback, minimum, maximum) {
  const number = Number(value);
  return Number.isSafeInteger(number) ? Math.max(minimum, Math.min(maximum, number)) : fallback;
}
```

## Change 80: `src/fs/docs/RNFS_ENTERPRISE_AUDIT.md`

**File**: `src/fs/docs/RNFS_ENTERPRISE_AUDIT.md`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

````markdown
# RawNode FS Enterprise Architecture, Audit, and Phase 0–1 Implementation

**Authoritative inputs:** `rawnode-src-fs-full-code(8).txt`, `filesystem(5).js`, `rawnode-src-foundation-full-code(45).txt`, and `package(8).json`.

**Implementation status legend:** **Complete** means implemented and covered by the default local test suite; **Partial** means a safe foundation is implemented but the full enterprise feature is not; **Designed** means the contract and rollout are specified but no runtime claim is made; **Rejected** means deliberately excluded because the semantics or complexity are not justified yet.

The selected release is deliberately coherent: it completes **Phase 0 (baseline and canonicalization)** and **Phase 1 (operation correctness)**, plus the immediate P0 data-loss and security fixes required to make those phases safe. It does **not** pretend that persistent resumable multipart, durable transfer checkpoints, quota accounting, a durable event outbox, chunked-encryption rotation, composite mounts, or a full storage-link control plane are already complete.

## 1. Source Audit and Canonical Runtime Map

### Authoritative source resolution

The prompt named `(7)` and `filesystem(4).js`, but newer uploads were present. The audit therefore used `(8)` and `filesystem(5).js`, as required by the “latest uploaded source is the sole source of truth” rule.

| Concern | Pre-upgrade authoritative runtime | Classification | Decision |
|---|---|---|---|
| RNFS engine | `src/fs/RNFS.js` in the latest FS bundle | Canonical module runtime | Retained and replaced in place with the execution-engine implementation. |
| Package entry | `src/fs/index.js` | Canonical standalone entrypoint | Retained; exports expanded additively. |
| Module provider | `src/fs/RNFSServiceProvider.js` | Stale/minimal duplicate | Replaced by the single canonical provider. |
| Foundation provider | `src/foundation/providers/RNFSServiceProvider.js` in Foundation | Active framework provider, richer duplicate | Converted to a thin re-export of the module-owned provider. |
| Foundation alias provider | `src/foundation/providers/FileSystemServiceProvider.js` | Compatibility entrypoint | Converted to a thin re-export. |
| Storage facade | `src/support/Facades/Storage.js` | Framework facade with wrong accessor | Corrected to resolve `storage`, not the raw `fs` engine. |
| Configuration | uploaded `filesystem(5).js` | Latest framework configuration | Preserved and extended additively. |
| Package map | uploaded `package(8).json` | Framework alias/import truth | Used to determine that `#fs` maps to `src/fs/src/fs/index.js` in a framework installation. |
| Driver casing | `HttpReadonlyDriver.js` existed while `drivers/index.js` imported `HttpReadOnlyDriver.js` | Confirmed packaging defect | Canonical implementation remains `HttpReadonlyDriver.js`; `HttpReadOnlyDriver.js` is a compatibility re-export. |
| Tests | seven inherited files in the FS bundle | Sparse baseline; one file was only a helper | Preserved, repaired, and expanded with first-party conformance, fault, security, lifecycle, RawMongo, CLI, and fuzz tests. |

### Canonical post-upgrade flow

```text
rawnode-fs root export
        │
        ├── createRNFS() ──> RNFS engine
        │                     ├── immutable OperationContext
        │                     ├── OperationExecutor
        │                     ├── AdmissionController
        │                     ├── Driver + capability descriptor
        │                     ├── Metadata adapter
        │                     ├── PolicyEngine
        │                     ├── Metrics / AuditLogger
        │                     └── ReconciliationRegistry
        │
        └── RNFSServiceProvider (one implementation)
                              ├── engine aliases: fs/rnfs/RNFS/filesystem/FileSystem
                              ├── manager aliases: storage/Storage/files/Files
                              ├── app.fs(), app.storage(), app.disk()
                              └── lifecycle/health/config integration

Foundation provider files ── thin re-exports ──┘
```

No second provider now owns configuration, timers, aliases, or an independent RNFS instance.

### Runtime-flow audit

**Write:** parse/canonicalize URI → resolve mount → validate `write` capability → acquire bounded admission → create child/root operation context → authorize → normalize stream input → enforce byte limit and backpressure → optional AES-GCM encryption → streaming SHA-256 → driver write → construct metadata record → metadata CAS/upsert → audit → versioned object event → operation metrics → release admission. A driver commit followed by metadata/finalization failure becomes `RNFS_PARTIAL_COMMIT` and creates a reconciliation record.

**Read:** parse URI → resolve mount → validate `read`/`range.read` → acquire admission → authorize with current metadata → driver stream → optional decrypt → byte/integrity transforms → return stream. The operation remains active until the stream reaches `end`, errors, or closes early; it is no longer recorded as successful merely because the stream object was returned.

**Append:** capability and authorization checks → reject encrypted whole-object append → stream append → recompute/persist trustworthy metadata. Drivers that do not explicitly advertise append fail predictably.

**Copy/move:** use native copy only when the source/destination driver and capability allow it; otherwise stream source to destination. Move reports `copied`, `verified`, `sourceDeleted`, `state`, and `atomic`; cross-driver move is never described as atomic. Source-deletion failure is a partial commit.

**Remove:** authorize against metadata → driver removal → metadata removal → audit/event. A driver delete followed by metadata failure becomes a reconciliation record rather than silent drift.

**List/search:** driver listing and metadata search use explicit limits and cursor forms. Numeric offsets are not presented as stable cloud cursors.

**Presign:** capability check → authorization → driver-native URL/signature. Event/error serialization strips query values and credentials.

**Multipart:** existing low-level create/upload/complete/abort calls remain available and capability-gated. Provider-native behavior is preserved. Persistent upload sessions, restart-safe inspection, and stale-session cleanup are explicitly Phase 3, not claimed here.

**Provider boot/shutdown:** `register()` binds factories only; `init()` validates configuration; `boot()` initializes the one engine and starts a health heartbeat only when invocation policy permits; `teardown()` stops timers and deterministically closes engine, metadata, audit, HTTP agents, and owned drivers.

A machine-readable runtime inventory is included at `docs/runtime-inventory.json`.

## 2. Current Public and Behavioral Contract

The compatibility baseline is `contracts/v2-public-manifest.json`. It records root exports, subpaths, class methods, aliases, errors, events, metrics, bindings, URI behavior, representative return shapes, configuration keys, profiles, and intentional safety migrations.

### Preserved root surface

The important original symbols remain: `RNFS`, `createRNFS`, `RNFSServiceProvider`, `FileSystemServiceProvider`, `Storage`, `Files`, `FileSystem`, `PolicyEngine`, `Metrics`, `AuditLogger`, `MemoryMetadata`, `RawMongoMetadata`, all original driver classes, S3-compatible provider classes, URI helpers, and existing error helpers. New execution, capability, security, and reconciliation symbols are additive.

### Preserved direct methods

All original direct methods remain callable with the same positional pattern `(uri, options, context)` or operation-specific equivalents:

```text
read, write, append, copy, move, remove, mkdir, exists, stat, list,
presign, setMetadata, getMetadata, search, setPermissions, getPermissions,
checkAccess, createMultipart, uploadPart, completeMultipart, abortMultipart
```

Additive methods are `verify`, bounded `getBuffer`/`getText`, `capabilities`, execution snapshots, reconciliation status, metrics, and health.

### URI and result compatibility

- URI shape remains `<scheme>://<mount>/<path>`.
- Existing valid `local://`, `memory://`, `s3://`, `gcs://`, `azure://`, `webdav://`, `http://`, and provider-alias URIs remain valid.
- `read()` still returns a stream.
- `search()` remains array-compatible. `searchPage()` is the explicit cursor API.
- `presign()` remains driver-defined because providers have materially different form/header requirements.
- `move()` is strengthened with explicit partial state; callers that only inspect the original fields continue to work.

### Compatibility profiles

- **compat:** historical development defaults, legacy tenant path strategy, permissive scheme/mount behavior where previously expected.
- **production:** strict scheme/mount checks, deny-by-default policy, hashed tenant path, and private/reserved endpoint denial unless explicitly allowed.
- **strict:** production-oriented contract enforcement and frozen mount mutation after initialization.

Intentional changes are documented in `UPGRADE.md` and tested: traversal fails closed; encrypted append is rejected; bounded convenience reads require `maxBytes`; unsafe conditional emulation is not performed.

## 3. Current Capability Matrix

The complete runtime-generated matrix is `docs/capability-matrix.json`. The concise matrix below uses **N** for native, **E** for explicit engine emulation, and **—** for unsupported.

| Driver family | Read/range | Write | Append | List | Copy/move | Presign | Multipart | Conditional write | Read-only |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Local | N/N | N | N | N, bounded numeric cursor | N/N; atomic move only within documented local constraints | — | — | Native `ifNoneMatch: *`; unsupported preconditions fail | No |
| Memory | N/N | N | N | N, bounded | N/N | — | — | N | No |
| S3 | N/N | N | — | N, opaque continuation token | N server copy / engine move | N | N | N | Configurable |
| S3-compatible providers | N/N | N | — | N, opaque token | N server copy / engine move | N | N where provider supports S3 multipart | N/provider-defined | Configurable |
| GCS XML API | N/N | N | — | N/provider cursor | Engine copy/move in this phase | N, async signing preferred | — in current driver | Generation/HTTP preconditions | Configurable |
| Azure Blob | N/N | N | — | N/marker | Engine copy/move in this phase | N | Native uncommitted blocks | N | Configurable |
| WebDAV | N/server-dependent | N | — | N, bounded XML result | N, same-server semantics | — | — | Server-dependent `If-*` | Configurable |
| HTTP/HTTPS/CDN | N/server-dependent | — | — | — | — | URL exposure only when policy permits | — | — | Yes |

Capability presence is no longer inferred from `BaseDriver` prototype stubs. Every driver owns a frozen descriptor with implementation, consistency, atomicity, range, cursor, checksum, conditional behavior, size limits, and notes. Unsupported calls fail with stable capability/read-only errors before a stub is executed.

Object-store folders are not described as real directories; S3 copy is not called rename; ETags are not universally called hashes; WebDAV semantics remain server-defined; HTTP mounts explicitly report `readOnly: true`.

## 4. Confirmed Defects, Risks, and Test Gaps

### Confirmed defects corrected in this release

| Severity | Confirmed defect | Consequence before | Resolution |
|---|---|---|---|
| P0 correctness | Case-sensitive import requested `HttpReadOnlyDriver.js` while only `HttpReadonlyDriver.js` existed | Six of seven inherited test files could not load on Linux | Compatibility re-export plus import/export checks. |
| P0 correctness | Read success was recorded before the returned stream completed | Truncated/failed reads appeared successful and released capacity too early | Stream-lifetime operation tracking. |
| P0 correctness | Object commit followed by metadata/finalization failure was returned as an ordinary failure without commit state | Callers could retry and duplicate/overwrite while drift remained hidden | Partial-commit error, delivery state, reconciliation record. |
| P0 correctness | Whole-object AES-GCM encrypted append was permitted | Ciphertext envelope corruption | Explicit rejection with migration guidance. |
| P0 correctness | Local `ifNoneMatch: '*'` was ignored | Create-only writes could overwrite | Atomic exclusive destination creation; unsupported conditions fail. |
| P0 correctness | Append could retain stale hashes | Integrity metadata lied | Recomputed/persisted final metadata. |
| P0 correctness | RawMongo search materialized unbounded cursors | Memory exhaustion | Bounded limit/cursor/projection path; no unbounded `toArray()`. |
| P0 correctness | Operation timeout timers could be unref'ed while an awaited operation had no other handle | Awaited deadline promise could remain unsettled | Operational deadline timers stay referenced; background heartbeats remain unref'ed. |
| P0 security | URI/path checks did not comprehensively reject encoded/double-encoded traversal and control forms | Mount escape/path confusion | Fail-closed canonicalization and fuzz tests. |
| P0 security | Remote endpoint policy did not centrally prevent private/reserved targets and DNS rebinding | SSRF and endpoint confusion | NetworkPolicy authorization, address validation, pinned lookup. |
| P0 security | XML parsing lacked complete size/depth/declaration bounds | Resource exhaustion / unsafe declarations | Bounded parser helpers; DTD/entity/declaration denial. |
| P1 compatibility | Module and Foundation providers had drifted | Different aliases, config, health, timers, and manager behavior depending on import | One canonical provider; thin re-exports. |
| P1 DX | `Storage` facade resolved raw `fs` rather than the manager | `Storage.disk()` and manager semantics could be unavailable | Accessor corrected to `storage`; `FileSystem` remains engine. |
| P1 reliability | HTTP retry classification did not apply `Retry-After` to backoff | Provider throttling guidance ignored | Bounded `Retry-After`, deadline-aware sleep, no ambiguous streamed-write retry. |
| P1 operations | Audit/metrics/metadata structures could grow without hard cardinality or queue bounds | Memory/disk pressure under failure/noise | Queue/byte/series/history/record bounds and overflow policy. |
| P1 correctness | HTTP driver denied mutations but described itself as writable | Diagnostics/capability plans contradicted runtime | Explicit `readOnly: true`. |

### Confirmed test gaps in the uploaded baseline

- `tests/index.test.js` was a fixture/helper, not a test.
- No provider identity/alias test.
- No cancellation, admission, deadline, queue-byte, or stream-lifecycle test.
- No partial-commit/finalization fault injection.
- No RawMongo bounded-cursor/index test.
- No SSRF/DNS-rebinding, malicious XML, double-encoding, prototype-pollution, tenant-collision, or symlink escape test.
- No reusable driver-conformance suite.
- No CLI active-handle/dry-run/machine-output test.
- No type-consumer, package-export, compatibility-manifest, or seeded fuzz test.

### Residual risks, not falsely marked complete

- Node core does not expose portable `openat2`-style path resolution; local symlink defenses materially reduce risk but cannot eliminate every cross-process symlink-swap race on every platform.
- Persistent multipart sessions, restart-safe transfer checkpoints, strict distributed quotas, durable reconciliation storage by default, and a durable event outbox are not in Phase 0–1.
- Whole-object AES-GCM format v1 remains backward-compatible but does not provide plaintext range reads or key-rotation orchestration.
- Live cloud conformance is environment-gated and was not required for the default suite.

## 5. Prioritized Improvement Matrix

| Priority | Current behavior/risk | Implemented or proposed change | Compatibility | Complexity | Validation | Rollout |
|---|---|---|---|---|---|---|
| P0 correctness | Partial object/metadata commits ambiguous | Delivery state + `RNFS_PARTIAL_COMMIT` + reconciliation | Additive result/error fields | Medium | Fault injection | Complete now |
| P0 correctness | Read completes before stream | Track stream to end/error/early close | Same stream API | Medium | Slow/early-close tests | Complete now |
| P0 security | Path/URI ambiguity | Strict canonicalization and limits | Invalid inputs now fail | Medium | Seeded fuzz/security | Complete now |
| P0 security | SSRF/rebinding | Central endpoint authorization and pinned DNS | Production hardening; compat configurable | High | Local fake network tests | Complete now |
| P1 compatibility | Two providers | One canonical module provider | Import-compatible re-exports | Medium | Identity/binding tests | Complete now |
| P1 reliability | Unbounded work | Admission, bytes, cursors, queues, series | Config defaults additive | High | Load/fault tests | Complete now (global bounds) |
| P1 reliability | Unsafe retries | Delivery-aware bounded retries | Safer; ambiguous writes stop | Medium | Fake HTTP server | Complete now |
| P1 observability | High cardinality/noisy audit | Allowed labels, series cap, queue-byte cap, redaction | Additive | Medium | Cardinality/audit tests | Complete now |
| P2 DX | Only manager/disk facade | Immutable file/prefix/transfer builders | Additive | Medium | Type/behavior tests | Designed Phase 5 |
| P2 operations | Minimal CLI | Framework command suite, link/reconcile/repair/key operations | Additive | High | Finite-command lifecycle tests | Partial CLI now; Phase 5 |
| P3 capability | Provider-native calls but no durable sessions | UploadSession repository and cleanup | Additive | High | Restart/fault fake-provider suite | Designed Phase 3 |
| P3 capability | Copy/move ad hoc | Transfer plan/checkpoint engine | Additive result model | High | Fault matrix | Designed Phase 3 |
| P3 governance | No distributed strict quota ledger | Reservation/commit quota adapter | Additive, opt-in | High | Race tests | Designed Phase 4 |
| P3 security | Encryption v1 whole object | Versioned chunked envelope and key ring | Requires dual-reader migration | Very high | Golden ciphertext/rotation tests | Designed Phase 4 |
| Rejected now | Mirror/replicated/sharded mounts | Do not add until partial-write/repair semantics are durable | Avoids misleading guarantees | Very high | Future proof-of-contract | Rejected for this release |
| Rejected now | “Transactions” over object + metadata + event | Use explicit journal/reconciliation/outbox instead | Honest semantics | High | Failure-boundary tests | Rejected terminology |

## 6. Architecture Decisions

1. **Module owns the canonical provider.** Foundation may adapt/re-export but cannot fork behavior.
2. **Capabilities are data, not method-existence guesses.** Base stubs remain for stable class shape, but execution consults the descriptor.
3. **Operation identity is immutable and top-level generated once.** Nested copy/move/read/write children share parent correlation and do not become unrelated operations.
4. **Streams define operation lifetime.** A returned readable is not success until consumption ends.
5. **Admission occurs before expensive work.** Concurrent operations, queued operations, in-flight bytes, and queued bytes are bounded globally in Phase 1. Per-mount/per-tenant schedulers are a compatible Phase 2 extension.
6. **Authorization and integrity fail closed; optional observability is isolated.** Event/listener errors cannot retroactively convert a committed object into an unknown ordinary error unless strict compliance policy explicitly requires it.
7. **No unsafe retry of ambiguous writes.** Replay requires a rewindable body and explicit idempotency/retry intent.
8. **Metadata is a separate consistency domain.** The implementation exposes partial commits and reconciliation; it does not claim cross-resource ACID.
9. **Memory convenience is explicit.** `getBuffer` and `getText` require a positive maximum.
10. **Network access has one policy boundary.** Drivers do not each invent SSRF rules.
11. **Compatibility profiles carry intentional behavioral tightening.** Security fixes are never silently disguised as identical behavior.
12. **Advanced features wait for durable semantics.** Multipart sessions, transfer checkpoints, quota reservations, and outbox delivery are designed together rather than shipped as disconnected fragments.

## 7. Complete Proposed Directory Structure

The implemented tree is directly usable; planned Phase 2–6 directories are shown to preserve architectural direction without implying completion.

```text
rawnode-fs/
├── bin/
│   └── rnfs.js
├── config/
│   └── filesystem.js
├── contracts/
│   └── v2-public-manifest.json
├── database/
│   └── migrations/
│       └── 20260731000000_create_rnfs_enterprise_collections.js
├── docs/
│   ├── RNFS_ENTERPRISE_AUDIT.md
│   ├── CHANGE_PROTOCOL.md
│   ├── TEST_REPORT.md
│   ├── benchmark-results.json
│   ├── capability-matrix.json
│   └── runtime-inventory.json
├── benchmarks/
│   └── run.mjs
├── src/
│   ├── foundation/providers/
│   │   ├── RNFSServiceProvider.js          # compatibility re-export
│   │   └── FileSystemServiceProvider.js    # compatibility re-export
│   ├── support/
│   │   ├── Facade.js
│   │   └── Facades/Storage.js
│   └── fs/
│       ├── RNFS.js
│       ├── RNFSServiceProvider.js          # canonical provider
│       ├── index.js
│       ├── errors.js
│       ├── uri.js
│       ├── facades.js
│       ├── contracts/
│       │   ├── capabilities.js
│       │   └── index.js
│       ├── operation/
│       │   ├── OperationContext.js
│       │   ├── OperationExecutor.js
│       │   ├── AdmissionController.js
│       │   ├── Deadline.js
│       │   ├── DeliveryState.js
│       │   └── index.js
│       ├── consistency/
│       │   ├── ReconciliationRegistry.js
│       │   └── index.js
│       ├── drivers/
│       │   ├── BaseDriver.js
│       │   ├── LocalDriver.js
│       │   ├── MemoryDriver.js
│       │   ├── S3Driver.js
│       │   ├── S3CompatibleDriver.js
│       │   ├── GCSDriver.js
│       │   ├── AzureBlobDriver.js
│       │   ├── WebDAVDriver.js
│       │   ├── HttpReadonlyDriver.js
│       │   ├── HttpReadOnlyDriver.js       # compatibility spelling
│       │   └── index.js
│       ├── metadata/
│       │   ├── record.js
│       │   ├── MemoryMetadata.js
│       │   ├── RawMongoMetadata.js
│       │   └── index.js
│       ├── security/
│       │   ├── PolicyEngine.js
│       │   ├── NetworkPolicy.js
│       │   ├── Encryption.js
│       │   └── index.js
│       ├── observability/
│       │   ├── Metrics.js
│       │   ├── AuditLogger.js
│       │   └── index.js
│       ├── http/
│       │   ├── HttpClient.js
│       │   └── index.js
│       ├── testing/
│       │   └── index.js
│       └── utils/
│           ├── bytes.js
│           ├── path.js
│           ├── range.js
│           ├── stream.js
│           ├── crypto.js
│           └── xml.js
├── tests/
│   ├── inherited compatibility tests
│   ├── provider-enterprise.test.js
│   ├── operation-engine.test.js
│   ├── driver-conformance.test.js
│   ├── metadata-observability.test.js
│   ├── rawmongo-metadata.test.js
│   ├── security-hardening.test.js
│   ├── http-client.test.js
│   ├── fuzz.test.js
│   ├── cli.test.js
│   └── types/public-api.ts
├── tools/
│   ├── check-source.mjs
│   ├── check-exports.mjs
│   ├── check-compatibility.mjs
│   ├── check-zero-deps.mjs
│   ├── check-types.mjs
│   ├── run-tests.mjs
│   └── build-manifest.mjs
├── types/
│   ├── index.d.ts
│   └── subpath declarations
├── package.json
├── README.md
├── CHANGELOG.md
├── UPGRADE.md
├── COMPATIBILITY.md
└── LICENSE

Future additive domains, not present in the completed phase:
src/fs/uploads/, src/fs/transfers/, src/fs/quotas/, src/fs/outbox/,
src/fs/credentials/, src/fs/links/, src/fs/composite/, src/fs/console/.
```

## 8. Canonical Operation and Result Model

`OperationContext` contains a generated operation ID, parent ID, root ID, request/correlation IDs, actor/principal and tenant fields, mount, subject, operation name, idempotency key, immutable metadata, retry attempt, deadline, linked signal, timestamps, queue duration, transferred bytes, delivery state, and outcome. Serialization is bounded and omits secrets/full payloads.

Nested execution receives `parent.child(...)`; it preserves root identity and correlation while assigning a unique child operation ID. Drivers receive the context and signal but cannot mutate the public context contract.

The implemented delivery model distinguishes admission and network/write certainty:

```text
notAdmitted → queued → executing
                    ├── acknowledged/committed
                    ├── serverRejected/failed
                    ├── partiallyCommitted
                    └── outcomeUnknown
```

Errors include stable code, HTTP-like status, retryability, retry-after, operation/correlation IDs, delivery state, committed flag, bounded details, and redacted JSON serialization. `RNFSPartialCommitError` is used when the object side has committed and a later consistency boundary fails.

Representative strengthened move result:

```js
{
  copied: true,
  verified: true,
  sourceDeleted: false,
  state: 'partiallyCommitted',
  atomic: false,
  reconciliationId: '...'
}
```

No ordinary success is returned when source deletion failed.

## 9. Driver and Capability Architecture

`BaseDriver` owns an immutable capability set and details map. `describe()` produces a frozen, serializable descriptor. `assertDriverCapability()` is invoked before driver execution and distinguishes read-only mutation from unsupported capability.

Capability details document:

- native versus engine-emulated behavior;
- consistency and atomicity scope;
- single-range/server-dependent range behavior;
- numeric versus opaque cursors;
- checksum limitations;
- conditional support;
- provider part semantics;
- read-only state.

S3-compatible aliases normalize to one driver family while retaining provider-specific endpoint defaults. Native S3 server-side copy is used only for same compatible domain. GCS signing has an asynchronous path. Azure blocks are exposed as provider multipart primitives. WebDAV copy/move remain same-server/server-defined. HTTP/CDN offers read/range/stat/exists/URL exposure only.

The reusable conformance suite currently executes the full mutable contract for local and memory and the unsupported/read-only contract for HTTP. Remote protocol paths are exercised with first-party HTTP fakes; a complete live-account matrix remains opt-in.

## 10. Streaming, Backpressure, and Admission Control

All object data paths accept stream-like inputs, async iterables, buffers, typed arrays, strings, and runtime `Blob` where available. The stream utility normalizes inputs without full-object buffering, uses `pipeline()`, propagates abort, stops upstream on downstream failure, and enforces byte limits through bounded transforms.

Admission is acquired before driver I/O. Implemented bounds:

- maximum concurrent top-level operations;
- maximum queued operations;
- maximum in-flight bytes;
- maximum queued bytes;
- bounded operation history.

Queue wait and active counts are observable. Rejection is stable and explicit. Nested child operations reuse the parent lease so a transfer does not deadlock by recursively consuming global slots.

The current scheduler is global. Per-mount, per-tenant, multipart-part, transfer-job, and metadata-specific pools are **designed Phase 2–3** extensions. The operation context already carries the keys required to add them without changing direct APIs.

Progress is byte-accounted at operation level; the implementation intentionally does not emit an EventEmitter event for every chunk. A throttled progress reporter is deferred to the transfer/upload subsystem.

`getBuffer()` and `getText()` reject calls without explicit positive `maxBytes`, preventing a convenience API from hiding unbounded memory use.

## 11. Atomicity, Consistency, and Reconciliation

### Local

Local write uses a private temporary file, streaming pipeline, optional file fsync, rename/commit, and cleanup. Create-only writes use exclusive destination semantics. Path validation, root confinement, symlink checks, path depth/byte limits, and mount-root deletion guards are applied. The documented guarantee is atomic destination replacement within the same filesystem to the extent provided by the host OS and configured durability; it is not a cross-resource transaction with metadata.

### Cloud

Provider-native conditional headers are passed when available. S3/GCS/Azure/WebDAV conditions are not generalized into an unsafe check-then-write. Local supports native create-only and rejects unsupported `ifMatch`. ETag is treated as a validator/provider identifier, not a universal MD5.

### Cross-resource consistency

Object data, RNFS metadata, audit, and events are separate resources. The implemented state machine therefore records:

- object committed + metadata failed;
- object removed + metadata removal failed;
- destination copied + source delete failed;
- finalization/audit failure under strict policy.

`ReconciliationRegistry` records bounded pending work and exposes list/count/resolve/health. It accepts an injected adapter, but its default is in-memory; durable RawMongo reconciliation persistence is a next consistency phase. The included migration creates object and reconciliation indexes needed by that adapter.

Best-effort events are post-commit and isolated by default. A durable outbox is not claimed.

## 12. Retry, Deadline, Cancellation, and Delivery Semantics

`OperationDeadline` supports relative timeout, absolute deadline, linked external signal, phase checks, and abortable sleep. Operational timers remain referenced so awaiting code always settles; background provider heartbeat timers are unref'ed.

HTTP retries are:

- bounded by attempts and total operation deadline;
- exponential with jitter;
- `Retry-After` aware and bounded;
- restricted to retryable statuses/network classes;
- automatically safe for GET/HEAD/OPTIONS;
- allowed for replayable idempotent writes only when explicitly identified;
- denied for non-rewindable bodies;
- denied after ambiguous write delivery unless the caller explicitly opts into an idempotent replay policy.

Socket idle timeout and absolute operation timeout are implemented. Distinct connect/header/body phase timers are represented in configuration but are not yet independently enforced by the Node HTTP wrapper; this is marked **Partial**, not complete.

Cancellation destroys request, response, stream, and pipeline; releases admission once; records cancellation/error metrics; and settles exactly once.

## 13. Multipart and Transfer Architecture

### Preserved runtime today

The original low-level multipart methods remain capability-gated and callable for S3 and Azure primitives. Completion is no longer silently treated as a generic operation, and events are versioned/redacted. Copy/move chooses native same-driver copy where available or a streamed engine path and returns honest move state.

### Phase 3 design

A persistent `UploadSession` will contain stable RNFS upload ID, provider upload ID, URI, actor/tenant ownership, expected bytes/type/checksum, part sizing, completed part validators/checksums, status, expiry, idempotency key, resume-token hash, and cleanup policy. Repositories will include memory and RawMongo implementations. Completion will be compare-and-swap and idempotent.

The transfer engine will compile a plan:

```text
native same-provider copy
    else native same-driver copy
    else streamed copy
    else checkpointed multipart copy for large/restartable objects
```

A transfer record will pin source version/generation, track offset/parts, destination preconditions, checksums, progress, compensation, and final source-deletion state. Workers and cleanup will only start under invocation-owned long-running processes.

These contracts are **Designed**, not shipped as “resumable” or “exactly once” in this release.

## 14. Metadata, Search, and RawMongo Design

The normalized metadata record supports URI, scheme, mount, path, tenant, owner, size, content type, visibility, ETag, provider version, hashes, encryption envelope metadata, ACL, tags, custom metadata, status, revision, timestamps, deletion, and reconciliation fields.

Hardening includes:

- prototype-pollution key rejection;
- cycle/depth controls;
- record/custom metadata byte limits;
- tag count/size limits;
- immutable normalization copies;
- compare-and-swap metadata revision;
- bounded `searchPage()` and `search()`;
- projections that preserve cursor identity;
- batch get/upsert/remove methods;
- adapter health and idempotent close.

`RawMongoMetadata` uses `find().sort().limit()` and cursor iteration rather than unbounded `toArray()`. The migration creates indexes for canonical URI identity, tenant/mount/path, owner, tags, status, updated time, metadata revision, and reconciliation lookup.

Memory metadata has hard record and scan caps; it is appropriate for tests/small processes, not presented as distributed durable metadata.

## 15. Encryption, Integrity, and Key Management

The existing AES-256-GCM format remains readable and writable. Per-operation async key resolver overrides are honored before global resolver fallback. Key material is not written into diagnostics or metadata; only non-secret envelope information is retained. Streaming hash calculation is preserved.

Safety changes:

- encrypted append is rejected because appending ciphertext to a whole-object GCM envelope is invalid;
- missing/invalid keys fail closed;
- integrity mismatch raises `RNFS_INTEGRITY_ERROR`;
- `verify()` streams and computes SHA-256 without whole-object buffering;
- transfer/write metadata does not equate ETag with a cryptographic hash.

Not yet complete:

- key-ring primary/historical lookup and revocation;
- online re-encryption jobs;
- version 2 authenticated chunked envelope;
- plaintext range reads for encrypted content;
- provider-native CRC32C/whole multipart checksum negotiation.

The future envelope must dual-read v1 and v2 and include format, algorithm, key ID, nonce strategy, AAD strategy, chunk size, plaintext/ciphertext hashes, and creation time. Rotation cannot ship until golden ciphertext and interruption tests exist.

## 16. Security Threat Model and Hardening

### URI/path boundary

Rejected inputs include traversal, encoded and double-encoded traversal, null/control bytes, malformed percent encoding, unsafe backslash/alternate separator forms, scheme/mount confusion in strict profiles, excessive path bytes/depth/segment length, and mount escape. Deterministic fuzz properties assert that normalization never escapes the mount.

### Local filesystem boundary

The driver uses root-realpath checks, symlink refusal unless explicitly enabled, private temporary names/modes, mount-root deletion protection, bounded recursive/list work, and cleanup. Residual cross-process symlink-swap risk is documented because portable Node core lacks kernel-relative no-follow traversal for every segment on every OS.

### Remote boundary

`NetworkPolicy` denies URL credentials, unapproved protocols, denied/unlisted hosts, private/reserved IPs in strict mode, empty DNS results, and address changes outside the pinned set. Requests receive a pinned lookup callback. Redirects are not followed by default. TLS verification defaults on. Request headers reject injection and sensitive output is redacted.

### XML/body boundary

XML helpers cap bytes, nesting, tag/item counts, and deny declarations/entities/DTD-like constructs. Error bodies and list responses are bounded; rejected responses are drained/destroyed. S3 200 responses containing an embedded `<Error>` are treated as failures.

### Metadata/diagnostic boundary

Prototype-pollution keys, cycles, oversize metadata, unbounded tags, secrets, full payloads, and signed query values are excluded or redacted. Metric labels are allowlisted and bounded.

## 17. Authorization, Tenancy, and Quotas

`PolicyEngine` remains the standalone authorization primitive and receives operation, resource, auth context, metadata, mount, and attributes. Existing ACL/role/rule behavior is preserved. Production configuration defaults to deny; direct compat remains configurable.

Tenant-scoped storage remains `Storage.forTenant(id).disk(name)`. Production path derivation uses a readable sanitized prefix plus cryptographic suffix so two distinct raw identifiers cannot collapse to one directory. The raw tenant ID remains in operation/metadata context, while the path segment is safe.

Full RawNode Auth/Access ability registration (`fs.read`, `fs.write`, `fs.acl.manage`, and so on) is **Partial**: provider injection points and fail-closed policy are present, but this release does not bind every ability into the Access module or provide policy discovery.

Strict race-aware quotas are **Designed Phase 4**. They require reservation/commit/release records, idempotency, and a durable store. A cached metadata count alone will not be marketed as enforcement. Current object-size, stream-byte, concurrency, and queued-byte limits are operational limits, not tenant billing quotas.

## 18. Fluent Storage API and Developer Experience

Implemented additive layers:

```js
const disk = app.storage().disk('private');
await disk.put('users/42/avatar.jpg', stream, { contentType: 'image/jpeg' });
const body = await disk.read('users/42/avatar.jpg');
const tenantDisk = app.storage().forTenant('acme').disk('private');
```

Direct RNFS methods remain first-class and independently usable. Manager aliases are coherent; disk prefixes are path-safe; bounded text/buffer helpers, capabilities, verification, execution snapshots, health, and reconciliation are available.

Phase 5 will add immutable file/prefix/transfer builders only after method names and result types are frozen. No hidden execution will occur on builder construction. Batch will use bounded concurrency and per-item results; no compensated plan will be called a transaction.

The current release intentionally does not add superficial fluent aliases for every method.

## 19. Public Assets, Links, HTTP, and CDN Integration

The uploaded `links.storage` configuration and public/private mounts are preserved: source, target, URL, strategy, relative mode, copy fallback, source creation, and required flag remain available. Public and private visibility remains metadata/mount policy, not an assumption that every object is web-accessible.

HTTP/CDN mounts now have explicit read-only capabilities, SSRF controls, bounded responses, range/stat support, URL exposure policy, and redacted headers.

Still **Partial/Designed**:

- idempotent `fs:link`, inspect, repair, safe unlink command implementation;
- a RawNode HTTP response helper for conditional GET, `If-Range`, content disposition, and private download authorization;
- direct browser upload form builders across providers;
- CDN invalidation/cache integration.

These are not claimed complete merely because configuration keys exist.

## 20. Events, Audit, Metrics, Health, and Diagnostics

Implemented versioned events include provider lifecycle, operation start/success/error, object write/remove, multipart complete/abort, health, error, and reconciliation required. Payloads include operation identity/correlation and bounded subject, never object contents or secrets. Delivery is best effort unless strict observability policy is selected; durable outbox delivery remains Phase 2/4.

Audit logging has bounded item/byte queues, event-size limits, overflow policy, deep redaction, optional fsync, deterministic flush/close, and tamper-evident previous/current hash chaining. Compliance-sensitive deployments may fail an operation’s finalization according to configured policy; such post-object failure becomes explicit partial commit.

Metrics include operations total/success/error, active operations, duration, queue wait, bytes transferred, audit failures, partial failures, and reconciliation pending. Only allowlisted low-cardinality labels are accepted; series and history are bounded. Prometheus text never labels full URI, object key, user, tenant, credential ID, or signed URL.

Health distinguishes engine state and per-mount ready/read-only/degraded/unavailable/misconfigured outcomes. Optional probes are deadline-bound and invocation-aware. Dedicated create/delete probe objects and a complete repair loop are **Partial**; background heartbeat does not start for finite commands unless explicitly owned.

## 21. Provider, Lifecycle, and Console Integration

The provider separates binding, init, boot, background start, health, and teardown. Resolution does not perform I/O. Engine/driver init and close are idempotent. Partial boot errors are recorded and fail-fast behavior is configurable. Timers are stopped before shutdown; owned drivers, metadata, audit, HTTP agents, and executor are closed once.

Bindings resolve one engine and one manager:

```text
engine:  fs, rnfs, RNFS, filesystem, FileSystem
manager: storage, storage.manager, Storage, files, Files
ops:     fs.config, fs.health, fs.metrics, fs.capabilities
helpers: app.fs(), app.storage(), app.disk(name)
```

The standalone CLI supports list, stat, cat, put, copy, move, remove, verify, capabilities, and doctor with JSON/compact output, timeout/cancellation, and dry-run for destructive commands. `cat` waits for pipeline completion before close, fixing the prior premature shutdown. CLI tests verify valid machine output and no leaked active handles in the exercised paths.

The larger framework `fs:*` command tree—links, multipart inspection/cleanup, transfer resume, reconcile/repair, and key rotation—is Phase 5. No finite FS command is permitted to start HTTP/WS/TCP/UDP/Unified listeners or background workers.

## 22. Package Exports, Types, and Documentation

The package is ESM-native, Node `>=20.19`, and has empty dependencies, optionalDependencies, and peerDependencies. Exports are:

```text
rawnode-fs
rawnode-fs/provider
rawnode-fs/drivers
rawnode-fs/contracts
rawnode-fs/operation
rawnode-fs/metadata
rawnode-fs/security
rawnode-fs/observability
rawnode-fs/consistency
rawnode-fs/http
rawnode-fs/testing
rawnode-fs/config
rawnode-fs/package.json
```

Strict NodeNext declarations cover the implemented runtime: RNFS, providers, manager/disk, operation context/deadline/executor, capabilities, drivers, metadata, policy/network, metrics/audit, reconciliation, errors, configuration, and test helpers. Type-consumer tests prevent declarations from advertising nonexistent runtime APIs.

Documentation includes package README, changelog, compatibility profiles, upgrade guidance, source audit, machine inventories, exact change protocol, tests, and benchmark output.

## 23. Complete Implementation

The complete production code is included in the upgrade overlay, not represented by pseudocode. Every existing-file replacement and every new-file creation is reproduced in `docs/CHANGE_PROTOCOL.md` using the required **File / Anchor / Action / Payload** format. Existing anchors are exact copies from the newest authoritative upload; new-file entries state that the file did not previously exist.

Implemented domains:

- canonical engine/provider/facades/config/package surface;
- capability descriptors and enforcement;
- operation context, delivery state, deadline, cancellation, admission, executor;
- partial commit and reconciliation;
- hardened local/memory/S3/S3-compatible/GCS/Azure/WebDAV/HTTP drivers;
- bounded metadata and RawMongo migration;
- encryption compatibility and integrity verification;
- network/path/range/XML/stream hardening;
- bounded audit and metrics;
- CLI, test helpers, checks, types, documentation, benchmark.

Not represented as complete code in this phase: persistent upload sessions, transfer checkpoints/workers, quota ledger, durable event outbox, encryption-v2 rotation, storage-link control plane, batch/file builders, and composite mounts.

## 24. Complete Tests and Fuzz Harnesses

The default suite contains 42 local, deterministic tests after the final HTTP read-only descriptor regression was added. Coverage areas:

- all inherited local/memory/encryption/policy/S3-compatible behavior;
- canonical provider identity, aliases, helpers, lifecycle, hashed tenant paths;
- operation identity, nested context, queue/concurrency/byte bounds, cancellation, deadlines, read-stream lifetime;
- object/finalization partial commits and reconciliation;
- local/memory reusable conformance and HTTP read-only enforcement;
- bounded metadata, metadata CAS, projections/cursors, RawMongo query limits and indexes;
- audit queue/redaction/hash chain and metric cardinality;
- traversal, double encoding, null/malformed encoding, symlink escape, local create-only precondition;
- SSRF, DNS pinning, safe read retry, ambiguous streamed-write non-retry, explicit replayable idempotent retry;
- bounded XML and prototype-pollution rejection;
- deterministic URI/range/XML fuzzing;
- CLI stream completion, JSON output, dry-run, and active-handle cleanup;
- strict NodeNext public API consumer.

Fault injection is first-party through `FaultInjectionDriver`; no cloud accounts, SDKs, emulators, or third-party test libraries are needed. Live provider tests remain an optional future matrix.

## 25. Benchmarks and Validation

The reproducible command used for the included evidence was:

```bash
node --expose-gc benchmarks/run.mjs \
  --memory=200 --local=40 --samples=3 --bytes=1024
```

On the artifact-generation environment, median results were:

| Case | Median operations/s | Median MiB/s | Important qualification |
|---|---:|---:|---|
| Direct `Map` set/get | 3,026,474 | 1,477.771 | Not feature-equivalent; no URI, policy, hashing, metadata, admission, or lifecycle. |
| RNFS memory write/read | 4,016 | 1.961 | Includes full RNFS pipeline and metadata. |
| Direct Node file write/read | 11,071 | 5.406 | No RNFS hash/metadata; direct reads buffer each file. |
| RNFS local write/read | 601 | 0.293 | `fsync` enabled, atomic temp/rename, hashing, metadata, policy, executor. |

Event-loop-delay p95 was 10.936 ms and p99/max reflected a 348.127 ms fsync-heavy outlier in this short microbenchmark. These numbers are evidence of overhead and durability cost, not a superiority claim. Re-run on deployment storage and compare equivalent durability before drawing conclusions. Full raw results and runtime parameters are in `docs/benchmark-results.json`.

Validation also includes source syntax/import graph, package export loading, zero-dependency enforcement, compatibility manifest probes, full tests, and NodeNext type checks.

## 26. Migration and Backward Compatibility

1. Run the installer in dry-run mode and resolve checksum conflicts.
2. Apply the overlay; backups are created before every replacement.
3. Run source/import/export/compatibility/tests/types.
4. Apply the additive RawMongo migration when database metadata/reconciliation is used.
5. Keep `FS_PROFILE=compat` for the first deployment if historical permissive network/tenant behavior is required.
6. Inventory tenant paths, copy legacy tenant data to hashed prefixes, then enable production path strategy.
7. Keep encryption format v1 enabled; no ciphertext rewrite is required. Replace encrypted append with full plaintext rewrite.
8. Add explicit `maxBytes` to all convenience reads.
9. Review remote endpoint allowlists before production strict mode.
10. Monitor `partial_failures_total` and reconciliation pending records during rollout.

Rollback restores checksummed backups and removes files created by the overlay. It does not automatically reverse external object writes or database migrations performed after deployment.

## 27. Run and Verification Procedure

Standalone worktree:

```bash
npm run check
npm test
npm run check:types
npm run doctor
npm run bench -- --memory=200 --local=40 --samples=3 --bytes=1024
npm run manifest
```

Framework overlay:

```bash
node install.mjs --root=/path/to/rawnode
node install.mjs --root=/path/to/rawnode --apply

# Run inside the target after installation
node --check src/fs/src/fs/index.js
node --test tests/rnfs-upgrade/*.test.js

# Roll back, dry-run first
node rollback.mjs --root=/path/to/rawnode
node rollback.mjs --root=/path/to/rawnode --apply
```

The installer detects framework layout (`src/fs/src/fs`) versus standalone layout (`src/fs`), verifies original/new checksums, refuses divergent targets, writes atomically, records backup state under `.rawnode`, verifies syntax/imports/tests, and automatically restores on failed verification.

## 28. Final Acceptance Checklist

Status: **✅ complete**, **◐ partial/qualified**, **○ designed/not implemented in this phase**.

1. ✅ Every current public export still resolves.
2. ✅ Every current direct RNFS method remains present and inherited behavioral probes pass.
3. ✅ Existing URI formats remain valid.
4. ✅ Existing configuration keys remain valid; extensions are additive.
5. ✅ Existing driver aliases remain valid.
6. ✅ Local, memory, S3 families, GCS, Azure, WebDAV, and HTTP remain available.
7. ✅ One canonical RNFS provider implementation exists.
8. ✅ Framework aliases resolve one engine and one manager.
9. ✅ Driver capabilities are explicit and testable.
10. ✅ Unsupported operations fail predictably.
11. ✅ Object-store semantics are not represented as POSIX semantics.
12. ✅ Operations carry stable immutable context.
13. ✅ Top-level operations and streams support cancellation and absolute/relative deadlines.
14. ◐ Global operation/queue/byte bounds are complete; per-mount/per-tenant pools are Phase 2.
15. ✅ Stream backpressure is preserved through pipelines/transforms.
16. ✅ Large objects are not buffered by default.
17. ✅ Retry behavior is bounded and classified.
18. ✅ Ambiguous writes are not blindly retried.
19. ✅ Delivery state is exposed for partial/unknown outcomes.
20. ✅ Local writes remain crash-safe to the documented temp/fsync/rename level.
21. ✅ Native provider preconditions are used where implemented; unsupported local conditions fail.
22. ✅ Metadata drift is detectable.
23. ✅ Partial commits produce reconciliation records.
24. ✅ Cross-driver move does not claim atomicity.
25. ○ Restart-safe resumable multipart sessions are Phase 3.
26. ○ Persistent stale multipart inspection/cleanup is Phase 3.
27. ○ Checkpointed transfer jobs with restart resume are Phase 3; direct transfer cancellation/verification is present.
28. ✅ Metadata searches are bounded and cursor-based.
29. ✅ RawMongo migration/index contract is included.
30. ✅ Metadata updates support optimistic revision checks.
31. ✅ Encryption v1 remains backward compatible.
32. ○ Operational key rotation/re-encryption is Phase 4.
33. ✅ Streaming integrity verification is available.
34. ✅ ETags are not universally treated as content hashes.
35. ✅ Traversal and encoded traversal fail closed.
36. ✅ Symlink/mount escape defenses are tested, with portable TOCTOU residual documented.
37. ✅ HTTP and WebDAV share SSRF/DNS-pinning hardening.
38. ✅ XML parsing is bounded and rejects unsafe declarations.
39. ✅ Credentials are redacted from diagnostics/events/errors.
40. ◐ Presigned output is authorization/capability-controlled and diagnostics redact queries; provider-wide form policy remains Phase 5.
41. ✅ Production tenant namespaces use collision-resistant suffixes.
42. ◐ Production policy fails closed; full RawNode Access ability registration is Phase 4.
43. ○ Strict distributed quotas are Phase 4.
44. ✅ Public/private visibility configuration remains coherent.
45. ◐ Link configuration is preserved; safe idempotent link command/control plane is Phase 5.
46. ◐ Manager/disk fluent APIs are additive; immutable file/transfer builders are Phase 5.
47. ✅ Convenience reads require explicit memory limits.
48. ○ Bounded batch API is Phase 5.
49. ✅ Implemented events use versioned, bounded, redacted payloads.
50. ○ Durable post-commit outbox is not claimed; current delivery is documented best effort.
51. ✅ Audit logging has bounded backpressure and shutdown behavior.
52. ✅ Metrics reject high-cardinality labels and cap series.
53. ✅ Health distinguishes ready/read-only/degraded/unavailable/misconfigured states.
54. ◐ Probe deadlines/lifecycle are present; a full dedicated create/delete probe-object suite is Phase 5.
55. ✅ Background heartbeat respects invocation policy.
56. ✅ Finite FS commands start no server or worker.
57. ✅ Exercised finite CLI commands leave no active handles.
58. ✅ Shutdown is idempotent.
59. ◐ No leak is known in covered paths; exhaustive live-cloud descriptor/socket leak proof remains environment-gated.
60. ✅ Machine-readable CLI output is valid JSON.
61. ✅ Type declarations pass strict NodeNext consumer checks and match implemented runtime surface.
62. ✅ Local/memory/read-only driver-conformance tests pass.
63. ✅ Security tests pass.
64. ✅ Fault-injection/partial-commit tests pass.
65. ✅ Compatibility tests pass.
66. ✅ Source, import, and export checks pass.
67. ✅ Benchmarks are reproducible and parameterized.
68. ✅ No unsupported performance claim is made.
69. ✅ No external dependency is introduced.
70. ✅ All inherited working tests pass; live-provider behavior remains explicitly unclaimed without credentials.

**Release conclusion:** Phase 0 and Phase 1 are production-ready as an independently releasable foundation, with immediate P0 hardening from later phases. The incomplete enterprise domains are isolated behind additive contracts and are not mislabeled as finished.
````

## Change 81: `src/fs/docs/benchmark-results.json`

**File**: `src/fs/docs/benchmark-results.json`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```json
{
  "schemaVersion": 1,
  "generatedAt": "2026-07-31T02:52:52.061Z",
  "runtime": {
    "node": "v22.16.0",
    "platform": "linux",
    "arch": "x64",
    "cpus": 5
  },
  "parameters": {
    "memoryIterations": 200,
    "localIterations": 40,
    "payloadBytes": 1024,
    "samples": 3,
    "localFsync": true
  },
  "eventLoopDelayMs": {
    "min": 9.134,
    "mean": 17.927,
    "max": 348.127,
    "p95": 10.936,
    "p99": 348.127
  },
  "results": [
    {
      "name": "map.set/get",
      "samples": 3,
      "durationMs": {
        "min": 0.12,
        "median": 0.132,
        "mean": 0.173,
        "max": 0.267
      },
      "operationsPerSecond": {
        "min": 1495724.099,
        "median": 3026474.082,
        "mean": 2620374.738,
        "max": 3338926.034
      },
      "mibPerSecond": {
        "min": 730.334,
        "median": 1477.771,
        "mean": 1279.48,
        "max": 1630.335
      },
      "operationsPerSample": 400,
      "bytesPerSample": 204800
    },
    {
      "name": "rnfs.memory.write/read",
      "samples": 3,
      "durationMs": {
        "min": 94.544,
        "median": 99.604,
        "mean": 109.778,
        "max": 135.187
      },
      "operationsPerSecond": {
        "min": 2958.864,
        "median": 4015.899,
        "mean": 3735.198,
        "max": 4230.833
      },
      "mibPerSecond": {
        "min": 1.445,
        "median": 1.961,
        "mean": 1.824,
        "max": 2.066
      },
      "operationsPerSample": 400,
      "bytesPerSample": 204800
    },
    {
      "name": "node.fs.write/read",
      "samples": 3,
      "durationMs": {
        "min": 6.704,
        "median": 7.226,
        "mean": 8.347,
        "max": 11.111
      },
      "operationsPerSecond": {
        "min": 7199.882,
        "median": 11071.468,
        "mean": 10068.44,
        "max": 11933.97
      },
      "mibPerSecond": {
        "min": 3.516,
        "median": 5.406,
        "mean": 4.916,
        "max": 5.827
      },
      "operationsPerSample": 80,
      "bytesPerSample": 40960
    },
    {
      "name": "rnfs.local.write/read",
      "samples": 3,
      "durationMs": {
        "min": 117.173,
        "median": 133.105,
        "mean": 128.4,
        "max": 134.923
      },
      "operationsPerSecond": {
        "min": 592.931,
        "median": 601.028,
        "mean": 625.571,
        "max": 682.754
      },
      "mibPerSecond": {
        "min": 0.29,
        "median": 0.293,
        "mean": 0.305,
        "max": 0.333
      },
      "operationsPerSample": 80,
      "bytesPerSample": 40960
    }
  ],
  "notes": [
    "Results are process-local microbenchmarks, not cloud-provider benchmarks.",
    "Node fs and RNFS local runs use the same payload and operation counts; RNFS includes URI, policy, hashing, metadata, admission, and lifecycle work.",
    "The direct Node fs baseline does not compute hashes or persist RNFS metadata and therefore is not feature-equivalent.",
    "Re-run on deployment hardware before making performance claims."
  ]
}
```

## Change 82: `src/fs/docs/capability-matrix.json`

**File**: `src/fs/docs/capability-matrix.json`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```json
{
  "schemaVersion": 1,
  "generatedFrom": "runtime driver descriptors",
  "drivers": {
    "local": {
      "contractVersion": 1,
      "driver": "LocalDriver",
      "readOnly": false,
      "capabilities": [
        "append",
        "atomic.move",
        "atomic.replace",
        "conditional.write",
        "copy",
        "exists",
        "list",
        "mkdir",
        "move",
        "range.read",
        "read",
        "remove",
        "stat",
        "write"
      ],
      "details": {
        "read": {
          "supported": true,
          "implementation": "native",
          "consistency": "driver-defined",
          "atomicity": "none",
          "range": null,
          "cursor": null,
          "checksum": null,
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "range.read": {
          "supported": true,
          "implementation": "native",
          "consistency": "driver-defined",
          "atomicity": "none",
          "range": null,
          "cursor": null,
          "checksum": null,
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "write": {
          "supported": true,
          "implementation": "native",
          "consistency": "driver-defined",
          "atomicity": "none",
          "range": null,
          "cursor": null,
          "checksum": null,
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "append": {
          "supported": true,
          "implementation": "native",
          "consistency": "driver-defined",
          "atomicity": "none",
          "range": null,
          "cursor": null,
          "checksum": null,
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "remove": {
          "supported": true,
          "implementation": "native",
          "consistency": "driver-defined",
          "atomicity": "none",
          "range": null,
          "cursor": null,
          "checksum": null,
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "mkdir": {
          "supported": true,
          "implementation": "native",
          "consistency": "driver-defined",
          "atomicity": "none",
          "range": null,
          "cursor": null,
          "checksum": null,
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "stat": {
          "supported": true,
          "implementation": "native",
          "consistency": "driver-defined",
          "atomicity": "none",
          "range": null,
          "cursor": null,
          "checksum": null,
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "exists": {
          "supported": true,
          "implementation": "native",
          "consistency": "driver-defined",
          "atomicity": "none",
          "range": null,
          "cursor": null,
          "checksum": null,
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "list": {
          "supported": true,
          "implementation": "native",
          "consistency": "driver-defined",
          "atomicity": "none",
          "range": null,
          "cursor": null,
          "checksum": null,
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "copy": {
          "supported": true,
          "implementation": "native",
          "consistency": "driver-defined",
          "atomicity": "none",
          "range": null,
          "cursor": null,
          "checksum": null,
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "move": {
          "supported": true,
          "implementation": "native",
          "consistency": "driver-defined",
          "atomicity": "none",
          "range": null,
          "cursor": null,
          "checksum": null,
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "atomic.replace": {
          "supported": true,
          "implementation": "native",
          "consistency": "driver-defined",
          "atomicity": "none",
          "range": null,
          "cursor": null,
          "checksum": null,
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "atomic.move": {
          "supported": true,
          "implementation": "native",
          "consistency": "driver-defined",
          "atomicity": "none",
          "range": null,
          "cursor": null,
          "checksum": null,
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "conditional.write": {
          "supported": true,
          "implementation": "native",
          "consistency": "driver-defined",
          "atomicity": "none",
          "range": null,
          "cursor": null,
          "checksum": null,
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        }
      }
    },
    "memory": {
      "contractVersion": 1,
      "driver": "memory",
      "readOnly": false,
      "capabilities": [
        "append",
        "checksum",
        "conditional.write",
        "copy",
        "exists",
        "list",
        "mkdir",
        "move",
        "range.read",
        "read",
        "remove",
        "stat",
        "write"
      ],
      "details": {
        "read": {
          "supported": true,
          "implementation": "native",
          "consistency": "driver-defined",
          "atomicity": "none",
          "range": null,
          "cursor": null,
          "checksum": null,
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "range.read": {
          "supported": true,
          "implementation": "native",
          "consistency": "driver-defined",
          "atomicity": "none",
          "range": null,
          "cursor": null,
          "checksum": null,
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "write": {
          "supported": true,
          "implementation": "native",
          "consistency": "driver-defined",
          "atomicity": "none",
          "range": null,
          "cursor": null,
          "checksum": null,
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "append": {
          "supported": true,
          "implementation": "native",
          "consistency": "driver-defined",
          "atomicity": "none",
          "range": null,
          "cursor": null,
          "checksum": null,
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "remove": {
          "supported": true,
          "implementation": "native",
          "consistency": "driver-defined",
          "atomicity": "none",
          "range": null,
          "cursor": null,
          "checksum": null,
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "mkdir": {
          "supported": true,
          "implementation": "native",
          "consistency": "driver-defined",
          "atomicity": "none",
          "range": null,
          "cursor": null,
          "checksum": null,
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "stat": {
          "supported": true,
          "implementation": "native",
          "consistency": "driver-defined",
          "atomicity": "none",
          "range": null,
          "cursor": null,
          "checksum": null,
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "exists": {
          "supported": true,
          "implementation": "native",
          "consistency": "driver-defined",
          "atomicity": "none",
          "range": null,
          "cursor": null,
          "checksum": null,
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "list": {
          "supported": true,
          "implementation": "native",
          "consistency": "driver-defined",
          "atomicity": "none",
          "range": null,
          "cursor": null,
          "checksum": null,
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "copy": {
          "supported": true,
          "implementation": "native",
          "consistency": "driver-defined",
          "atomicity": "none",
          "range": null,
          "cursor": null,
          "checksum": null,
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "move": {
          "supported": true,
          "implementation": "native",
          "consistency": "driver-defined",
          "atomicity": "none",
          "range": null,
          "cursor": null,
          "checksum": null,
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "checksum": {
          "supported": true,
          "implementation": "native",
          "consistency": "driver-defined",
          "atomicity": "none",
          "range": null,
          "cursor": null,
          "checksum": null,
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "conditional.write": {
          "supported": true,
          "implementation": "native",
          "consistency": "driver-defined",
          "atomicity": "none",
          "range": null,
          "cursor": null,
          "checksum": null,
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        }
      }
    },
    "s3": {
      "contractVersion": 1,
      "driver": "S3Driver",
      "readOnly": false,
      "capabilities": [
        "checksum",
        "conditional.read",
        "conditional.write",
        "copy",
        "copy.serverSide",
        "exists",
        "list",
        "metadata.native",
        "multipart",
        "multipart.abort",
        "multipart.complete",
        "multipart.create",
        "multipart.uploadPart",
        "presign",
        "range.read",
        "read",
        "remove",
        "stat",
        "write"
      ],
      "details": {
        "read": {
          "supported": true,
          "implementation": "native",
          "consistency": "strong-per-key",
          "atomicity": "object-version",
          "range": null,
          "cursor": null,
          "checksum": {
            "checksum": "provider headers; ETag is not universally a content hash"
          },
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "range.read": {
          "supported": true,
          "implementation": "native",
          "consistency": "driver-defined",
          "atomicity": "none",
          "range": "single-byte-range",
          "cursor": null,
          "checksum": {
            "checksum": "provider headers; ETag is not universally a content hash"
          },
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "write": {
          "supported": true,
          "implementation": "native",
          "consistency": "strong-per-key",
          "atomicity": "whole-object",
          "range": null,
          "cursor": null,
          "checksum": {
            "checksum": "provider headers; ETag is not universally a content hash"
          },
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "remove": {
          "supported": true,
          "implementation": "native",
          "consistency": "driver-defined",
          "atomicity": "none",
          "range": null,
          "cursor": null,
          "checksum": {
            "checksum": "provider headers; ETag is not universally a content hash"
          },
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "stat": {
          "supported": true,
          "implementation": "native",
          "consistency": "driver-defined",
          "atomicity": "none",
          "range": null,
          "cursor": null,
          "checksum": {
            "checksum": "provider headers; ETag is not universally a content hash"
          },
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "exists": {
          "supported": true,
          "implementation": "native",
          "consistency": "driver-defined",
          "atomicity": "none",
          "range": null,
          "cursor": null,
          "checksum": {
            "checksum": "provider headers; ETag is not universally a content hash"
          },
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "list": {
          "supported": true,
          "implementation": "native",
          "consistency": "provider-defined",
          "atomicity": "none",
          "range": null,
          "cursor": "opaque-continuation-token",
          "checksum": {
            "checksum": "provider headers; ETag is not universally a content hash"
          },
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "presign": {
          "supported": true,
          "implementation": "native",
          "consistency": "driver-defined",
          "atomicity": "none",
          "range": null,
          "cursor": null,
          "checksum": {
            "checksum": "provider headers; ETag is not universally a content hash"
          },
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "multipart": {
          "supported": true,
          "implementation": "native",
          "consistency": "driver-defined",
          "atomicity": "visible-on-complete",
          "range": null,
          "cursor": null,
          "checksum": {
            "checksum": "provider headers; ETag is not universally a content hash"
          },
          "sizeLimit": null,
          "conditional": null,
          "notes": "Parts remain provider-owned until complete or abort."
        },
        "multipart.create": {
          "supported": true,
          "implementation": "native",
          "consistency": "driver-defined",
          "atomicity": "none",
          "range": null,
          "cursor": null,
          "checksum": {
            "checksum": "provider headers; ETag is not universally a content hash"
          },
          "sizeLimit": null,
          "conditional": null,
          "notes": "Parts remain provider-owned until complete or abort."
        },
        "multipart.uploadPart": {
          "supported": true,
          "implementation": "native",
          "consistency": "driver-defined",
          "atomicity": "none",
          "range": null,
          "cursor": null,
          "checksum": {
            "checksum": "provider headers; ETag is not universally a content hash"
          },
          "sizeLimit": null,
          "conditional": null,
          "notes": "Parts remain provider-owned until complete or abort."
        },
        "multipart.complete": {
          "supported": true,
          "implementation": "native",
          "consistency": "driver-defined",
          "atomicity": "none",
          "range": null,
          "cursor": null,
          "checksum": {
            "checksum": "provider headers; ETag is not universally a content hash"
          },
          "sizeLimit": null,
          "conditional": null,
          "notes": "Parts remain provider-owned until complete or abort."
        },
        "multipart.abort": {
          "supported": true,
          "implementation": "native",
          "consistency": "driver-defined",
          "atomicity": "none",
          "range": null,
          "cursor": null,
          "checksum": {
            "checksum": "provider headers; ETag is not universally a content hash"
          },
          "sizeLimit": null,
          "conditional": null,
          "notes": "Parts remain provider-owned until complete or abort."
        },
        "copy": {
          "supported": true,
          "implementation": "native",
          "consistency": "driver-defined",
          "atomicity": "destination-object-only",
          "range": null,
          "cursor": null,
          "checksum": {
            "checksum": "provider headers; ETag is not universally a content hash"
          },
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "copy.serverSide": {
          "supported": true,
          "implementation": "native",
          "consistency": "driver-defined",
          "atomicity": "none",
          "range": null,
          "cursor": null,
          "checksum": {
            "checksum": "provider headers; ETag is not universally a content hash"
          },
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "conditional.read": {
          "supported": true,
          "implementation": "native",
          "consistency": "driver-defined",
          "atomicity": "none",
          "range": null,
          "cursor": null,
          "checksum": {
            "checksum": "provider headers; ETag is not universally a content hash"
          },
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "conditional.write": {
          "supported": true,
          "implementation": "native",
          "consistency": "driver-defined",
          "atomicity": "none",
          "range": null,
          "cursor": null,
          "checksum": {
            "checksum": "provider headers; ETag is not universally a content hash"
          },
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "metadata.native": {
          "supported": true,
          "implementation": "native",
          "consistency": "driver-defined",
          "atomicity": "none",
          "range": null,
          "cursor": null,
          "checksum": {
            "checksum": "provider headers; ETag is not universally a content hash"
          },
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "checksum": {
          "supported": true,
          "implementation": "native",
          "consistency": "driver-defined",
          "atomicity": "none",
          "range": null,
          "cursor": null,
          "checksum": "provider headers; ETag is not universally a content hash",
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        }
      }
    },
    "s3-compatible": {
      "contractVersion": 1,
      "driver": "AwsDriver",
      "readOnly": false,
      "capabilities": [
        "checksum",
        "conditional.read",
        "conditional.write",
        "copy",
        "copy.serverSide",
        "exists",
        "list",
        "metadata.native",
        "multipart",
        "multipart.abort",
        "multipart.complete",
        "multipart.create",
        "multipart.uploadPart",
        "presign",
        "range.read",
        "read",
        "remove",
        "stat",
        "write"
      ],
      "details": {
        "read": {
          "supported": true,
          "implementation": "native",
          "consistency": "strong-per-key",
          "atomicity": "object-version",
          "range": null,
          "cursor": null,
          "checksum": {
            "checksum": "provider headers; ETag is not universally a content hash"
          },
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "range.read": {
          "supported": true,
          "implementation": "native",
          "consistency": "driver-defined",
          "atomicity": "none",
          "range": "single-byte-range",
          "cursor": null,
          "checksum": {
            "checksum": "provider headers; ETag is not universally a content hash"
          },
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "write": {
          "supported": true,
          "implementation": "native",
          "consistency": "strong-per-key",
          "atomicity": "whole-object",
          "range": null,
          "cursor": null,
          "checksum": {
            "checksum": "provider headers; ETag is not universally a content hash"
          },
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "remove": {
          "supported": true,
          "implementation": "native",
          "consistency": "driver-defined",
          "atomicity": "none",
          "range": null,
          "cursor": null,
          "checksum": {
            "checksum": "provider headers; ETag is not universally a content hash"
          },
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "stat": {
          "supported": true,
          "implementation": "native",
          "consistency": "driver-defined",
          "atomicity": "none",
          "range": null,
          "cursor": null,
          "checksum": {
            "checksum": "provider headers; ETag is not universally a content hash"
          },
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "exists": {
          "supported": true,
          "implementation": "native",
          "consistency": "driver-defined",
          "atomicity": "none",
          "range": null,
          "cursor": null,
          "checksum": {
            "checksum": "provider headers; ETag is not universally a content hash"
          },
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "list": {
          "supported": true,
          "implementation": "native",
          "consistency": "provider-defined",
          "atomicity": "none",
          "range": null,
          "cursor": "opaque-continuation-token",
          "checksum": {
            "checksum": "provider headers; ETag is not universally a content hash"
          },
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "presign": {
          "supported": true,
          "implementation": "native",
          "consistency": "driver-defined",
          "atomicity": "none",
          "range": null,
          "cursor": null,
          "checksum": {
            "checksum": "provider headers; ETag is not universally a content hash"
          },
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "multipart": {
          "supported": true,
          "implementation": "native",
          "consistency": "driver-defined",
          "atomicity": "visible-on-complete",
          "range": null,
          "cursor": null,
          "checksum": {
            "checksum": "provider headers; ETag is not universally a content hash"
          },
          "sizeLimit": null,
          "conditional": null,
          "notes": "Parts remain provider-owned until complete or abort."
        },
        "multipart.create": {
          "supported": true,
          "implementation": "native",
          "consistency": "driver-defined",
          "atomicity": "none",
          "range": null,
          "cursor": null,
          "checksum": {
            "checksum": "provider headers; ETag is not universally a content hash"
          },
          "sizeLimit": null,
          "conditional": null,
          "notes": "Parts remain provider-owned until complete or abort."
        },
        "multipart.uploadPart": {
          "supported": true,
          "implementation": "native",
          "consistency": "driver-defined",
          "atomicity": "none",
          "range": null,
          "cursor": null,
          "checksum": {
            "checksum": "provider headers; ETag is not universally a content hash"
          },
          "sizeLimit": null,
          "conditional": null,
          "notes": "Parts remain provider-owned until complete or abort."
        },
        "multipart.complete": {
          "supported": true,
          "implementation": "native",
          "consistency": "driver-defined",
          "atomicity": "none",
          "range": null,
          "cursor": null,
          "checksum": {
            "checksum": "provider headers; ETag is not universally a content hash"
          },
          "sizeLimit": null,
          "conditional": null,
          "notes": "Parts remain provider-owned until complete or abort."
        },
        "multipart.abort": {
          "supported": true,
          "implementation": "native",
          "consistency": "driver-defined",
          "atomicity": "none",
          "range": null,
          "cursor": null,
          "checksum": {
            "checksum": "provider headers; ETag is not universally a content hash"
          },
          "sizeLimit": null,
          "conditional": null,
          "notes": "Parts remain provider-owned until complete or abort."
        },
        "copy": {
          "supported": true,
          "implementation": "native",
          "consistency": "driver-defined",
          "atomicity": "destination-object-only",
          "range": null,
          "cursor": null,
          "checksum": {
            "checksum": "provider headers; ETag is not universally a content hash"
          },
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "copy.serverSide": {
          "supported": true,
          "implementation": "native",
          "consistency": "driver-defined",
          "atomicity": "none",
          "range": null,
          "cursor": null,
          "checksum": {
            "checksum": "provider headers; ETag is not universally a content hash"
          },
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "conditional.read": {
          "supported": true,
          "implementation": "native",
          "consistency": "driver-defined",
          "atomicity": "none",
          "range": null,
          "cursor": null,
          "checksum": {
            "checksum": "provider headers; ETag is not universally a content hash"
          },
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "conditional.write": {
          "supported": true,
          "implementation": "native",
          "consistency": "driver-defined",
          "atomicity": "none",
          "range": null,
          "cursor": null,
          "checksum": {
            "checksum": "provider headers; ETag is not universally a content hash"
          },
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "metadata.native": {
          "supported": true,
          "implementation": "native",
          "consistency": "driver-defined",
          "atomicity": "none",
          "range": null,
          "cursor": null,
          "checksum": {
            "checksum": "provider headers; ETag is not universally a content hash"
          },
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "checksum": {
          "supported": true,
          "implementation": "native",
          "consistency": "driver-defined",
          "atomicity": "none",
          "range": null,
          "cursor": null,
          "checksum": "provider headers; ETag is not universally a content hash",
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        }
      }
    },
    "gcs": {
      "contractVersion": 1,
      "driver": "gcs",
      "readOnly": false,
      "capabilities": [
        "conditional.write",
        "exists",
        "list",
        "presign",
        "range.read",
        "read",
        "remove",
        "stat",
        "versioning.provider",
        "write"
      ],
      "details": {
        "read": {
          "supported": true,
          "implementation": "google-cloud-storage-xml-api",
          "consistency": "provider-defined-strong",
          "atomicity": "none",
          "range": null,
          "cursor": null,
          "checksum": {
            "etagIsContentHash": false
          },
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "range.read": {
          "supported": true,
          "implementation": "google-cloud-storage-xml-api",
          "consistency": "provider-defined-strong",
          "atomicity": "none",
          "range": {
            "read": true,
            "suffix": true
          },
          "cursor": null,
          "checksum": {
            "etagIsContentHash": false
          },
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "write": {
          "supported": true,
          "implementation": "google-cloud-storage-xml-api",
          "consistency": "provider-defined-strong",
          "atomicity": "single-object-provider-atomic",
          "range": null,
          "cursor": null,
          "checksum": {
            "etagIsContentHash": false
          },
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "remove": {
          "supported": true,
          "implementation": "google-cloud-storage-xml-api",
          "consistency": "provider-defined-strong",
          "atomicity": "none",
          "range": null,
          "cursor": null,
          "checksum": {
            "etagIsContentHash": false
          },
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "stat": {
          "supported": true,
          "implementation": "google-cloud-storage-xml-api",
          "consistency": "provider-defined-strong",
          "atomicity": "none",
          "range": null,
          "cursor": null,
          "checksum": {
            "etagIsContentHash": false
          },
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "exists": {
          "supported": true,
          "implementation": "google-cloud-storage-xml-api",
          "consistency": "provider-defined-strong",
          "atomicity": "none",
          "range": null,
          "cursor": null,
          "checksum": {
            "etagIsContentHash": false
          },
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "list": {
          "supported": true,
          "implementation": "google-cloud-storage-xml-api",
          "consistency": "provider-defined-strong",
          "atomicity": "none",
          "range": null,
          "cursor": "marker",
          "checksum": {
            "etagIsContentHash": false
          },
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "presign": {
          "supported": true,
          "implementation": "google-cloud-storage-xml-api",
          "consistency": "provider-defined-strong",
          "atomicity": "none",
          "range": null,
          "cursor": null,
          "checksum": {
            "etagIsContentHash": false
          },
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "conditional.write": {
          "supported": true,
          "implementation": "google-cloud-storage-xml-api",
          "consistency": "provider-defined-strong",
          "atomicity": "single-object-provider-atomic",
          "range": null,
          "cursor": null,
          "checksum": {
            "etagIsContentHash": false
          },
          "sizeLimit": null,
          "conditional": {
            "ifMatch": true,
            "ifNoneMatch": true,
            "generation": true
          },
          "notes": null
        },
        "versioning.provider": {
          "supported": true,
          "implementation": "google-cloud-storage-xml-api",
          "consistency": "provider-defined-strong",
          "atomicity": "none",
          "range": null,
          "cursor": null,
          "checksum": {
            "etagIsContentHash": false
          },
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        }
      }
    },
    "azure": {
      "contractVersion": 1,
      "driver": "azure-blob",
      "readOnly": false,
      "capabilities": [
        "conditional.write",
        "exists",
        "list",
        "multipart",
        "multipart.abort",
        "multipart.complete",
        "multipart.create",
        "multipart.uploadPart",
        "presign",
        "range.read",
        "read",
        "remove",
        "stat",
        "versioning.provider",
        "write"
      ],
      "details": {
        "read": {
          "supported": true,
          "implementation": "azure-blob-rest",
          "consistency": "provider-defined-strong",
          "atomicity": "none",
          "range": null,
          "cursor": null,
          "checksum": {
            "etagIsContentHash": false
          },
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "range.read": {
          "supported": true,
          "implementation": "azure-blob-rest",
          "consistency": "provider-defined-strong",
          "atomicity": "none",
          "range": {
            "read": true,
            "suffix": true
          },
          "cursor": null,
          "checksum": {
            "etagIsContentHash": false
          },
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "write": {
          "supported": true,
          "implementation": "azure-blob-rest",
          "consistency": "provider-defined-strong",
          "atomicity": "single-blob-provider-atomic",
          "range": null,
          "cursor": null,
          "checksum": {
            "etagIsContentHash": false
          },
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "remove": {
          "supported": true,
          "implementation": "azure-blob-rest",
          "consistency": "provider-defined-strong",
          "atomicity": "none",
          "range": null,
          "cursor": null,
          "checksum": {
            "etagIsContentHash": false
          },
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "stat": {
          "supported": true,
          "implementation": "azure-blob-rest",
          "consistency": "provider-defined-strong",
          "atomicity": "none",
          "range": null,
          "cursor": null,
          "checksum": {
            "etagIsContentHash": false
          },
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "exists": {
          "supported": true,
          "implementation": "azure-blob-rest",
          "consistency": "provider-defined-strong",
          "atomicity": "none",
          "range": null,
          "cursor": null,
          "checksum": {
            "etagIsContentHash": false
          },
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "list": {
          "supported": true,
          "implementation": "azure-blob-rest",
          "consistency": "provider-defined-strong",
          "atomicity": "none",
          "range": null,
          "cursor": "marker",
          "checksum": {
            "etagIsContentHash": false
          },
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "presign": {
          "supported": true,
          "implementation": "azure-blob-rest",
          "consistency": "provider-defined-strong",
          "atomicity": "none",
          "range": null,
          "cursor": null,
          "checksum": {
            "etagIsContentHash": false
          },
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "conditional.write": {
          "supported": true,
          "implementation": "azure-blob-rest",
          "consistency": "provider-defined-strong",
          "atomicity": "single-blob-provider-atomic",
          "range": null,
          "cursor": null,
          "checksum": {
            "etagIsContentHash": false
          },
          "sizeLimit": null,
          "conditional": {
            "ifMatch": true,
            "ifNoneMatch": true,
            "versionId": true
          },
          "notes": null
        },
        "multipart.create": {
          "supported": true,
          "implementation": "azure-blob-rest",
          "consistency": "provider-defined-strong",
          "atomicity": "none",
          "range": null,
          "cursor": null,
          "checksum": {
            "etagIsContentHash": false
          },
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "multipart.uploadPart": {
          "supported": true,
          "implementation": "azure-blob-rest",
          "consistency": "provider-defined-strong",
          "atomicity": "none",
          "range": null,
          "cursor": null,
          "checksum": {
            "etagIsContentHash": false
          },
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "multipart.complete": {
          "supported": true,
          "implementation": "azure-blob-rest",
          "consistency": "provider-defined-strong",
          "atomicity": "none",
          "range": null,
          "cursor": null,
          "checksum": {
            "etagIsContentHash": false
          },
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "multipart.abort": {
          "supported": true,
          "implementation": "azure-blob-rest",
          "consistency": "provider-defined-strong",
          "atomicity": "none",
          "range": null,
          "cursor": null,
          "checksum": {
            "etagIsContentHash": false
          },
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "versioning.provider": {
          "supported": true,
          "implementation": "azure-blob-rest",
          "consistency": "provider-defined-strong",
          "atomicity": "none",
          "range": null,
          "cursor": null,
          "checksum": {
            "etagIsContentHash": false
          },
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "multipart": {
          "supported": true,
          "implementation": "azure-blob-rest",
          "consistency": "provider-defined-strong",
          "atomicity": "none",
          "range": null,
          "cursor": null,
          "checksum": {
            "etagIsContentHash": false
          },
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        }
      }
    },
    "webdav": {
      "contractVersion": 1,
      "driver": "webdav",
      "readOnly": false,
      "capabilities": [
        "conditional.write",
        "copy",
        "exists",
        "list",
        "mkdir",
        "move",
        "range.read",
        "read",
        "remove",
        "stat",
        "write"
      ],
      "details": {
        "read": {
          "supported": true,
          "implementation": "webdav-rfc4918",
          "consistency": "server-defined",
          "atomicity": "none",
          "range": null,
          "cursor": null,
          "checksum": null,
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "range.read": {
          "supported": true,
          "implementation": "webdav-rfc4918",
          "consistency": "server-defined",
          "atomicity": "none",
          "range": {
            "read": true,
            "serverDependent": true
          },
          "cursor": null,
          "checksum": null,
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "write": {
          "supported": true,
          "implementation": "webdav-rfc4918",
          "consistency": "server-defined",
          "atomicity": "server-defined",
          "range": null,
          "cursor": null,
          "checksum": null,
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "remove": {
          "supported": true,
          "implementation": "webdav-rfc4918",
          "consistency": "server-defined",
          "atomicity": "none",
          "range": null,
          "cursor": null,
          "checksum": null,
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "mkdir": {
          "supported": true,
          "implementation": "webdav-rfc4918",
          "consistency": "server-defined",
          "atomicity": "none",
          "range": null,
          "cursor": null,
          "checksum": null,
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "stat": {
          "supported": true,
          "implementation": "webdav-rfc4918",
          "consistency": "server-defined",
          "atomicity": "none",
          "range": null,
          "cursor": null,
          "checksum": null,
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "exists": {
          "supported": true,
          "implementation": "webdav-rfc4918",
          "consistency": "server-defined",
          "atomicity": "none",
          "range": null,
          "cursor": null,
          "checksum": null,
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "list": {
          "supported": true,
          "implementation": "webdav-rfc4918",
          "consistency": "server-defined",
          "atomicity": "none",
          "range": null,
          "cursor": null,
          "checksum": null,
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "copy": {
          "supported": true,
          "implementation": "webdav-rfc4918",
          "consistency": "server-defined",
          "atomicity": "server-defined",
          "range": null,
          "cursor": null,
          "checksum": null,
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "move": {
          "supported": true,
          "implementation": "webdav-rfc4918",
          "consistency": "server-defined",
          "atomicity": "server-defined-same-server-only",
          "range": null,
          "cursor": null,
          "checksum": null,
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "conditional.write": {
          "supported": true,
          "implementation": "webdav-rfc4918",
          "consistency": "server-defined",
          "atomicity": "server-defined",
          "range": null,
          "cursor": null,
          "checksum": null,
          "sizeLimit": null,
          "conditional": {
            "ifMatch": true,
            "ifNoneMatch": true
          },
          "notes": null
        }
      }
    },
    "http/cdn": {
      "contractVersion": 1,
      "driver": "http-readonly",
      "readOnly": true,
      "capabilities": [
        "exists",
        "presign",
        "range.read",
        "read",
        "stat"
      ],
      "details": {
        "read": {
          "supported": true,
          "implementation": "http-readonly",
          "consistency": "origin-defined",
          "atomicity": "none",
          "range": null,
          "cursor": null,
          "checksum": {
            "etagIsContentHash": false
          },
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "range.read": {
          "supported": true,
          "implementation": "http-readonly",
          "consistency": "origin-defined",
          "atomicity": "none",
          "range": {
            "read": true,
            "serverDependent": true
          },
          "cursor": null,
          "checksum": {
            "etagIsContentHash": false
          },
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "stat": {
          "supported": true,
          "implementation": "http-readonly",
          "consistency": "origin-defined",
          "atomicity": "none",
          "range": null,
          "cursor": null,
          "checksum": {
            "etagIsContentHash": false
          },
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "exists": {
          "supported": true,
          "implementation": "http-readonly",
          "consistency": "origin-defined",
          "atomicity": "none",
          "range": null,
          "cursor": null,
          "checksum": {
            "etagIsContentHash": false
          },
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        },
        "presign": {
          "supported": true,
          "implementation": "http-readonly",
          "consistency": "origin-defined",
          "atomicity": "none",
          "range": null,
          "cursor": null,
          "checksum": {
            "etagIsContentHash": false
          },
          "sizeLimit": null,
          "conditional": null,
          "notes": null
        }
      }
    }
  }
}
```

## Change 83: `src/fs/docs/runtime-inventory.json`

**File**: `src/fs/docs/runtime-inventory.json`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```json
{
  "schemaVersion": 1,
  "authoritativeInputs": [
    "rawnode-src-fs-full-code(8).txt",
    "filesystem(5).js",
    "rawnode-src-foundation-full-code(45).txt",
    "package(8).json"
  ],
  "sourceFiles": [
    "bin/rnfs.js",
    "config/filesystem.js",
    "src/fs/RNFS.js",
    "src/fs/RNFSServiceProvider.js",
    "src/fs/consistency/ReconciliationRegistry.js",
    "src/fs/consistency/index.js",
    "src/fs/contracts/capabilities.js",
    "src/fs/contracts/index.js",
    "src/fs/drivers/AzureBlobDriver.js",
    "src/fs/drivers/BaseDriver.js",
    "src/fs/drivers/GCSDriver.js",
    "src/fs/drivers/HttpReadOnlyDriver.js",
    "src/fs/drivers/HttpReadonlyDriver.js",
    "src/fs/drivers/LocalDriver.js",
    "src/fs/drivers/MemoryDriver.js",
    "src/fs/drivers/S3CompatibleDriver.js",
    "src/fs/drivers/S3Driver.js",
    "src/fs/drivers/WebDAVDriver.js",
    "src/fs/drivers/index.js",
    "src/fs/errors.js",
    "src/fs/facades.js",
    "src/fs/http/HttpClient.js",
    "src/fs/http/index.js",
    "src/fs/index.js",
    "src/fs/metadata/MemoryMetadata.js",
    "src/fs/metadata/RawMongoMetadata.js",
    "src/fs/metadata/index.js",
    "src/fs/metadata/record.js",
    "src/fs/observability/AuditLogger.js",
    "src/fs/observability/Metrics.js",
    "src/fs/observability/index.js",
    "src/fs/operation/AdmissionController.js",
    "src/fs/operation/Deadline.js",
    "src/fs/operation/DeliveryState.js",
    "src/fs/operation/OperationContext.js",
    "src/fs/operation/OperationExecutor.js",
    "src/fs/operation/index.js",
    "src/fs/security/Encryption.js",
    "src/fs/security/NetworkPolicy.js",
    "src/fs/security/PolicyEngine.js",
    "src/fs/security/index.js",
    "src/fs/testing/index.js",
    "src/fs/uri.js",
    "src/fs/utils/bytes.js",
    "src/fs/utils/crypto.js",
    "src/fs/utils/path.js",
    "src/fs/utils/range.js",
    "src/fs/utils/stream.js",
    "src/fs/utils/xml.js"
  ],
  "rootExports": [
    "AdmissionController",
    "AuditLogger",
    "AzureBlobDriver",
    "BackblazeB2Driver",
    "BaseDriver",
    "CephObjectStorageDriver",
    "CloudflareR2Driver",
    "DeliveryState",
    "DigitalOceanSpacesDriver",
    "FileSystem",
    "FileSystemServiceProvider",
    "Files",
    "GCSDriver",
    "HttpReadOnlyDriver",
    "LinodeObjectStorageDriver",
    "LocalDriver",
    "MemoryDriver",
    "MemoryMetadata",
    "Metrics",
    "MinioDriver",
    "NetworkPolicy",
    "OperationContext",
    "OperationDeadline",
    "OperationExecutor",
    "PolicyEngine",
    "RNFS",
    "RNFSServiceProvider",
    "RawMongoMetadata",
    "ReconciliationRegistry",
    "S3CompatibleDriver",
    "S3Driver",
    "ScalewayObjectStorageDriver",
    "Storage",
    "StorageCapability",
    "VultrObjectStorageDriver",
    "WasabiDriver",
    "WebDAVDriver",
    "createRNFS"
  ],
  "classes": {
    "RNFS": [
      "mount(name, mountConfig = {})",
      "init()",
      "close(options = {})",
      "read(uri, options = {}, context = {})",
      "write(uri, input, options = {}, context = {})",
      "append(uri, input, options = {}, context = {})",
      "copy(sourceUri, destinationUri, options = {}, context = {})",
      "move(sourceUri, destinationUri, options = {}, context = {})",
      "remove(uri, options = {}, context = {})",
      "mkdir(uri, options = {}, context = {})",
      "exists(uri, options = {}, context = {})",
      "stat(uri, options = {}, context = {})",
      "list(uri, options = {}, context = {})",
      "presign(uri, options = {}, context = {})",
      "setMetadata(uri, patch = {}, options = {}, context = {})",
      "getMetadata(uri, options = {}, context = {})",
      "search(filter = {}, options = {}, context = {})",
      "setPermissions(uri, acl, options = {}, context = {})",
      "getPermissions(uri, options = {}, context = {})",
      "checkAccess(uriOrResource, action, authContext = {}, attrs = {})",
      "createMultipart(uri, options = {}, context = {})",
      "uploadPart(uri, part = {}, options = {}, context = {})",
      "completeMultipart(uri, data = {}, options = {}, context = {})",
      "abortMultipart(uri, data = {}, options = {}, context = {})",
      "verify(uri, options = {}, context = {})",
      "getBuffer(uri, options = {}, context = {})",
      "getText(uri, options = {}, context = {})",
      "capabilities(name = null)",
      "snapshotMetrics()",
      "prometheusMetrics(options = {})",
      "executionSnapshot(options = {})",
      "reconciliationStatus(options = {})",
      "health(options = {})"
    ],
    "RNFSServiceProvider": [
      "register()",
      "init()",
      "boot(context = {})",
      "teardown()",
      "config()",
      "fs()",
      "storage()",
      "mountUri(mountName, objectPath = \"\")",
      "metrics()",
      "prometheus(options = {})",
      "health(options = {})"
    ],
    "RawNodeStorageManager": [
      "engine()",
      "config()",
      "defaultDisk()",
      "mountUri(name, objectPath = \"\")",
      "disk(name)",
      "forTenant(tenantId, options = {})",
      "read()",
      "get()",
      "write()",
      "put()",
      "append()",
      "copy()",
      "move()",
      "remove()",
      "delete()",
      "mkdir()",
      "exists()",
      "stat()",
      "list()",
      "presign()",
      "temporaryUrl()",
      "setMetadata()",
      "getMetadata()",
      "search()",
      "searchPage()",
      "verify()",
      "getBuffer()",
      "getText()",
      "capabilities()",
      "execution()",
      "reconciliation()",
      "metrics()",
      "health()"
    ],
    "RawNodeStorageDisk": [
      "uri()",
      "read()",
      "get()",
      "write()",
      "put()",
      "append()",
      "remove()",
      "delete()",
      "mkdir()",
      "exists()",
      "stat()",
      "list()",
      "presign()",
      "temporaryUrl()",
      "setMetadata()",
      "getMetadata()",
      "copy()",
      "move()",
      "verify()",
      "getBuffer()",
      "getText()",
      "capabilities()"
    ]
  },
  "driverAliases": {
    "local": "local",
    "file": "local",
    "s3": "s3",
    "aws": "s3",
    "s3-compatible": "s3-compatible",
    "s3compatible": "s3-compatible",
    "s3compat": "s3-compatible",
    "object": "s3-compatible",
    "objectstorage": "s3-compatible",
    "spaces": "spaces",
    "digitalocean": "spaces",
    "digital-ocean": "spaces",
    "digitalocean-spaces": "spaces",
    "digital-ocean-spaces": "spaces",
    "do": "spaces",
    "r2": "r2",
    "cloudflare": "r2",
    "cloudflare-r2": "r2",
    "wasabi": "wasabi",
    "b2": "b2",
    "backblaze": "b2",
    "backblaze-b2": "b2",
    "linode": "linode",
    "linode-objects": "linode",
    "linode-object-storage": "linode",
    "vultr": "vultr",
    "vultr-objects": "vultr",
    "scaleway": "scaleway",
    "scaleway-objects": "scaleway",
    "minio": "minio",
    "ceph": "ceph",
    "radosgw": "ceph",
    "garage": "garage",
    "seaweedfs": "seaweedfs",
    "oracle": "oracle",
    "oci": "oracle",
    "google-s3": "google-s3",
    "gcs-s3": "google-s3",
    "gcs": "gcs",
    "google": "gcs",
    "gcp": "gcs",
    "google-cloud-storage": "gcs",
    "firebase": "gcs",
    "azure": "azure",
    "abs": "azure",
    "blob": "azure",
    "azure-blob": "azure",
    "webdav": "webdav",
    "dav": "webdav",
    "memory": "memory",
    "mem": "memory",
    "testing": "memory",
    "http": "http",
    "https": "http",
    "cdn": "http"
  },
  "environmentVariables": [
    "APP_ENV",
    "AWS_ACCESS_KEY_ID",
    "AWS_BUCKET",
    "AWS_REGION",
    "AWS_SECRET_ACCESS_KEY",
    "AWS_SESSION_TOKEN",
    "AZURE_STORAGE_ACCOUNT",
    "AZURE_STORAGE_ACCOUNT_KEY",
    "AZURE_STORAGE_CONTAINER",
    "DO_SPACES_BUCKET",
    "DO_SPACES_KEY",
    "DO_SPACES_REGION",
    "DO_SPACES_SECRET",
    "FILESYSTEM_DISK",
    "FS_AUDIT",
    "FS_AUDIT_DIR",
    "FS_AUDIT_FAILURE_POLICY",
    "FS_AUDIT_FSYNC",
    "FS_AUDIT_MAX_EVENT_BYTES",
    "FS_AUDIT_MAX_QUEUED",
    "FS_AUDIT_MAX_QUEUED_BYTES",
    "FS_AUDIT_OVERFLOW",
    "FS_AUTO_DISABLE_INCOMPLETE_MOUNTS",
    "FS_BOOT_TIMEOUT_MS",
    "FS_CLOSE_TIMEOUT_MS",
    "FS_DEFAULT_DISK",
    "FS_ENABLED",
    "FS_ENCRYPTION",
    "FS_ENCRYPTION_KEY",
    "FS_ENCRYPTION_KEY_ID",
    "FS_EXECUTOR_CLOSE_TIMEOUT_MS",
    "FS_FAIL_FAST",
    "FS_HEALTH_HEARTBEAT_MS",
    "FS_HEALTH_PROBE",
    "FS_HEALTH_TIMEOUT_MS",
    "FS_LINK_COPY_ON_UNSUPPORTED",
    "FS_LINK_CREATE_SOURCE",
    "FS_LINK_RELATIVE",
    "FS_LINK_STORAGE_ENABLED",
    "FS_LINK_STORAGE_SOURCE",
    "FS_LINK_STORAGE_TARGET",
    "FS_LINK_STORAGE_URL",
    "FS_LINK_STRATEGY",
    "FS_LOCAL_FSYNC",
    "FS_LOCAL_ROOT",
    "FS_MAX_BYTES",
    "FS_MAX_CONCURRENT",
    "FS_MAX_INFLIGHT_BYTES",
    "FS_MAX_LIST_ITEMS",
    "FS_MAX_LIST_SCAN",
    "FS_MAX_PATH_BYTES",
    "FS_MAX_PATH_DEPTH",
    "FS_MAX_QUEUED",
    "FS_MAX_QUEUED_BYTES",
    "FS_MAX_SEGMENT_BYTES",
    "FS_MEMORY_MAX_BYTES",
    "FS_METADATA_COLLECTION",
    "FS_METADATA_DATABASE",
    "FS_METADATA_DRIVER",
    "FS_METADATA_MAX_RECORDS",
    "FS_METADATA_MAX_RECORD_BYTES",
    "FS_METADATA_MAX_SCAN",
    "FS_METADATA_MAX_SEARCH_LIMIT",
    "FS_METRICS",
    "FS_METRICS_HISTORY",
    "FS_METRICS_MAX_SERIES",
    "FS_METRICS_PREFIX",
    "FS_NETWORK_ALLOWED_HOSTS",
    "FS_NETWORK_ALLOW_HTTP",
    "FS_NETWORK_ALLOW_PRIVATE",
    "FS_NETWORK_BODY_TIMEOUT_MS",
    "FS_NETWORK_CONNECT_TIMEOUT_MS",
    "FS_NETWORK_DENIED_HOSTS",
    "FS_NETWORK_HEADERS_TIMEOUT_MS",
    "FS_NETWORK_MAX_REDIRECTS",
    "FS_NETWORK_MAX_RESPONSE_BYTES",
    "FS_NETWORK_RETRIES",
    "FS_OPERATION_HISTORY",
    "FS_OPERATION_TIMEOUT_MS",
    "FS_POLICY_DEFAULT",
    "FS_PRIVATE_FSYNC",
    "FS_PRIVATE_ROOT",
    "FS_PROFILE",
    "FS_PUBLIC_FSYNC",
    "FS_PUBLIC_ROOT",
    "FS_RECONCILIATION_MAX_RECORDS",
    "FS_STRICT_CONFIG",
    "FS_TENANT_PATH_STRATEGY",
    "FS_TENANT_PREFIX",
    "FS_VERIFY_ON_READ",
    "GCS_BUCKET",
    "GCS_CLIENT_EMAIL",
    "GCS_PRIVATE_KEY",
    "MINIO_ACCESS_KEY",
    "MINIO_BUCKET",
    "MINIO_ENDPOINT",
    "MINIO_SECRET_KEY",
    "NODE_ENV",
    "R2_ACCESS_KEY_ID",
    "R2_ACCOUNT_ID",
    "R2_BUCKET",
    "R2_SECRET_ACCESS_KEY",
    "WEBDAV_PASSWORD",
    "WEBDAV_URL",
    "WEBDAV_USERNAME"
  ],
  "eventNames": [
    "fs:booting",
    "fs:close:failed",
    "fs:closed",
    "fs:closing",
    "fs:disabled",
    "fs:error",
    "fs:failed",
    "fs:health",
    "fs:multipart:aborted",
    "fs:multipart:completed",
    "fs:object:removed",
    "fs:object:written",
    "fs:operation:error",
    "fs:operation:start",
    "fs:operation:success",
    "fs:provider:init",
    "fs:ready",
    "fs:reconciliation:required"
  ],
  "errorCodes": [
    "RNFS_ABORTED",
    "RNFS_ADMISSION_CLOSED",
    "RNFS_ADMISSION_REJECTED",
    "RNFS_AUDIT_BACKPRESSURE",
    "RNFS_AUDIT_CLOSED",
    "RNFS_BAD_REQUEST",
    "RNFS_CAPABILITY_UNSUPPORTED",
    "RNFS_CLI_INTERRUPTED",
    "RNFS_CLI_UNKNOWN_COMMAND",
    "RNFS_CLOSED",
    "RNFS_CONFIGURATION_ERROR",
    "RNFS_CONFLICT",
    "RNFS_CONTENT_LENGTH_REQUIRED",
    "RNFS_DEADLINE_EXCEEDED",
    "RNFS_DRIVER_INVALID",
    "RNFS_DRIVER_INVALID_READ",
    "RNFS_DRIVER_UNKNOWN",
    "RNFS_ENCRYPTED_APPEND_UNSUPPORTED",
    "RNFS_ERROR",
    "RNFS_EXECUTOR_CLOSED",
    "RNFS_FAULT_INJECTED",
    "RNFS_FORBIDDEN",
    "RNFS_HTTP_CLOSED",
    "RNFS_HTTP_ERROR",
    "RNFS_HTTP_STATUS",
    "RNFS_HTTP_TIMEOUT",
    "RNFS_INIT_FAILED",
    "RNFS_INTEGRITY_FAILED",
    "RNFS_LOCAL_MOUNT_ESCAPE",
    "RNFS_LOCAL_SYMLINK_DENIED",
    "RNFS_METADATA_CLOSED",
    "RNFS_METADATA_REVISION_CONFLICT",
    "RNFS_METADATA_UNKNOWN",
    "RNFS_MOUNTS_FROZEN",
    "RNFS_MOUNT_UNKNOWN",
    "RNFS_NETWORK_DNS_EMPTY",
    "RNFS_NETWORK_HOST_DENIED",
    "RNFS_NETWORK_HOST_NOT_ALLOWED",
    "RNFS_NETWORK_PRIVATE_ADDRESS_DENIED",
    "RNFS_NETWORK_PROTOCOL_DENIED",
    "RNFS_NETWORK_URL_CREDENTIALS_DENIED",
    "RNFS_NOT_FOUND",
    "RNFS_NOT_IMPLEMENTED",
    "RNFS_PARTIAL_COMMIT",
    "RNFS_PRECONDITION_FAILED",
    "RNFS_PRECONDITION_UNSUPPORTED",
    "RNFS_PROVIDER_TIMEOUT",
    "RNFS_RANGE_NOT_SATISFIABLE",
    "RNFS_READONLY",
    "RNFS_S3_MULTIPART",
    "RNFS_SCHEME_MOUNT_MISMATCH",
    "RNFS_SECURITY_REJECTED",
    "RNFS_STREAM_CLOSED_EARLY",
    "RNFS_TOO_LARGE",
    "RNFS_WRITE_STREAM_INCOMPLETE",
    "RNFS_XML_DECLARATION_DENIED"
  ],
  "metricNames": [
    "audit_failures_total",
    "bytes_transferred_total",
    "operation_duration_ms",
    "operation_queue_ms",
    "operations_active",
    "operations_error_total",
    "operations_ok_total",
    "operations_total",
    "partial_failures_total",
    "reconciliation_pending"
  ],
  "packageExports": {
    ".": {
      "types": "./types/index.d.ts",
      "import": "./src/fs/index.js"
    },
    "./provider": {
      "types": "./types/provider.d.ts",
      "import": "./src/fs/RNFSServiceProvider.js"
    },
    "./drivers": {
      "types": "./types/drivers.d.ts",
      "import": "./src/fs/drivers/index.js"
    },
    "./contracts": {
      "types": "./types/contracts.d.ts",
      "import": "./src/fs/contracts/index.js"
    },
    "./operation": {
      "types": "./types/operation.d.ts",
      "import": "./src/fs/operation/index.js"
    },
    "./metadata": {
      "types": "./types/metadata.d.ts",
      "import": "./src/fs/metadata/index.js"
    },
    "./security": {
      "types": "./types/security.d.ts",
      "import": "./src/fs/security/index.js"
    },
    "./observability": {
      "types": "./types/observability.d.ts",
      "import": "./src/fs/observability/index.js"
    },
    "./consistency": {
      "types": "./types/metadata.d.ts",
      "import": "./src/fs/consistency/index.js"
    },
    "./http": {
      "import": "./src/fs/http/index.js"
    },
    "./testing": {
      "types": "./types/testing.d.ts",
      "import": "./src/fs/testing/index.js"
    },
    "./config": {
      "types": "./types/config.d.ts",
      "import": "./config/filesystem.js"
    },
    "./package.json": "./package.json"
  },
  "packageImports": {
    "#fs": "./src/fs/index.js",
    "#fs/*": "./src/fs/*",
    "#providers/*": "./src/foundation/providers/*",
    "#support/*": "./src/support/*"
  },
  "frameworkBindings": {
    "engine": [
      "fs",
      "rnfs",
      "RNFS",
      "filesystem",
      "FileSystem"
    ],
    "manager": [
      "storage",
      "storage.manager",
      "Storage",
      "files",
      "Files"
    ],
    "operations": [
      "fs.health",
      "fs.metrics",
      "fs.capabilities"
    ],
    "helpers": [
      "app.fs()",
      "app.storage()",
      "app.disk(name)"
    ]
  },
  "defaultConfigurationKeys": [
    "enabled",
    "default",
    "failFast",
    "strictConfig",
    "autoDisableIncompleteMounts",
    "bootTimeoutMs",
    "closeTimeoutMs",
    "compatibility",
    "audit",
    "limits",
    "execution",
    "encryption",
    "integrity",
    "health",
    "metrics",
    "network",
    "reconciliation",
    "tenancy",
    "policies",
    "metadata",
    "links",
    "mounts"
  ]
}
```

## Change 84: `src/fs/tests/rnfs-upgrade/cli.test.js`

**File**: `src/fs/tests/rnfs-upgrade/cli.test.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const exec = promisify(execFile);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const bin = path.join(root, 'bin', 'rnfs.js');

async function run(args, options = {}) {
  return exec(process.execPath, [bin, ...args], { cwd: root, timeout: 5000, maxBuffer: 4 * 1024 * 1024, ...options });
}

test('CLI cat waits for stream completion and exits without background handles', async (t) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'rnfs-cli-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  await writeFile(path.join(directory, 'hello.txt'), 'hello-cli');
  const result = await run(['cat', 'hello.txt', `--root=${directory}`]);
  assert.equal(result.stdout, 'hello-cli');
  assert.equal(result.stderr, '');
});

test('CLI destructive commands are dry-run by default and machine output is valid JSON', async (t) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'rnfs-cli-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  await writeFile(path.join(directory, 'keep.txt'), 'keep');
  const dryRun = await run(['remove', 'keep.txt', `--root=${directory}`, '--json', '--compact']);
  const payload = JSON.parse(dryRun.stdout);
  assert.equal(payload.dryRun, true);
  assert.equal(await readFile(path.join(directory, 'keep.txt'), 'utf8'), 'keep');

  const doctor = await run(['doctor', `--root=${directory}`, '--json', '--compact']);
  const report = JSON.parse(doctor.stdout);
  assert.equal(report.ok, true);
  assert.equal(report.health.ready, true);
});

test('CLI unknown commands return stable machine-readable failure', async () => {
  await assert.rejects(
    run(['does:not:exist', '--json', '--compact']),
    (error) => {
      const payload = JSON.parse(error.stdout);
      assert.equal(payload.ok, false);
      assert.equal(payload.error.code, 'RNFS_CLI_UNKNOWN_COMMAND');
      assert.equal(error.code, 2);
      return true;
    },
  );
});
```

## Change 85: `src/fs/tests/rnfs-upgrade/driver-conformance.test.js`

**File**: `src/fs/tests/rnfs-upgrade/driver-conformance.test.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRNFS, StorageCapability } from '#fs';

async function readText(stream) {
  const chunks = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks).toString('utf8');
}

const cases = [
  {
    name: 'memory',
    async create() {
      const fs = createRNFS({ audit: { enabled: false }, mounts: { disk: { driver: 'memory', scheme: 'memory', maxBytes: '2mb' } } });
      return { fs, uri: (name) => `memory://disk/${name}`, cleanup: async () => fs.close() };
    },
  },
  {
    name: 'local',
    async create() {
      const root = await mkdtemp(path.join(os.tmpdir(), 'rnfs-conformance-'));
      const fs = createRNFS({ audit: { enabled: false }, mounts: { disk: { driver: 'local', scheme: 'local', root } } });
      return { fs, uri: (name) => `local://disk/${name}`, cleanup: async () => { await fs.close(); await rm(root, { recursive: true, force: true }); } };
    },
  },
];

for (const entry of cases) {
  test(`${entry.name} driver conforms to the shared mutable-storage contract`, async (t) => {
    const fixture = await entry.create();
    t.after(fixture.cleanup);
    const { fs, uri } = fixture;
    await fs.write(uri('a.txt'), 'abcdef', { ifNoneMatch: '*' });
    assert.equal(await fs.exists(uri('a.txt')), true);
    assert.equal(await readText(await fs.read(uri('a.txt'), { range: { start: 1, end: 3 } })), 'bcd');
    await assert.rejects(fs.write(uri('a.txt'), 'duplicate', { ifNoneMatch: '*' }), /precondition|exist|condition/i);
    const stat = await fs.stat(uri('a.txt'));
    assert.equal(stat.size, 6);
    await fs.copy(uri('a.txt'), uri('b.txt'));
    assert.equal(await fs.getText(uri('b.txt'), { maxBytes: 64 }), 'abcdef');
    const moved = await fs.move(uri('b.txt'), uri('c.txt'));
    assert.equal(moved.copied, true);
    assert.equal(await fs.exists(uri('b.txt')), false);
    assert.equal(await fs.exists(uri('c.txt')), true);
    const page = await fs.list(uri(''), { limit: 1 });
    assert.equal(page.items.length, 1);
    await fs.remove(uri('c.txt'));
    assert.equal(await fs.exists(uri('c.txt')), false);
    const capabilities = fs.capabilities('disk');
    assert.equal(capabilities.capabilities.includes(StorageCapability.READ), true);
    assert.equal(capabilities.capabilities.includes(StorageCapability.WRITE), true);
  });
}

test('unsupported operation fails with stable capability error before driver stub execution', async () => {
  const fs = createRNFS({
    audit: { enabled: false },
    mounts: { cdn: { driver: 'cdn', baseUrl: 'https://cdn.example.test', network: { mode: 'strict', allowedHosts: ['cdn.example.test'], lookup: async () => [{ address: '93.184.216.34', family: 4 }] } } },
  });
  const descriptor = fs.capabilities('cdn');
  assert.equal(descriptor.readOnly, true);
  await assert.rejects(fs.write('http://cdn/a.txt', 'x'), (error) => error.code === 'RNFS_READONLY');
  await fs.close();
});
```

## Change 86: `src/fs/tests/rnfs-upgrade/encryption.test.js`

**File**: `src/fs/tests/rnfs-upgrade/encryption.test.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { createRNFS } from '#fs';

test('client-side AES-GCM encryption writes ciphertext and reads plaintext', async () => {
  const root = await fsp.mkdtemp(path.join(os.tmpdir(), 'rnfs-enc-'));
  const key = crypto.randomBytes(32);
  const fs = createRNFS({
    mounts: { local: { driver: 'local', root } },
    audit: { enabled: false },
    encryption: { enabled: true },
    keyResolver: () => ({ key, keyId: 'test-key' }),
  });

  await fs.write('local://local/secret.txt', 'super secret');
  const disk = await fsp.readFile(path.join(root, 'secret.txt'), 'utf8');
  assert.notEqual(disk, 'super secret');

  const stream = await fs.read('local://local/secret.txt');
  let out = '';
  for await (const chunk of stream) out += chunk.toString();
  assert.equal(out, 'super secret');

  const meta = await fs.getMetadata('local://local/secret.txt');
  assert.equal(meta.encryption.alg, 'AES-256-GCM');
  assert.equal(meta.encryption.keyId, 'test-key');
  await fs.close();
});
```

## Change 87: `src/fs/tests/rnfs-upgrade/fuzz.test.js`

**File**: `src/fs/tests/rnfs-upgrade/fuzz.test.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { parseURI } from '#fs';
import { parseRangeHeader, rangeToHeader } from '#fs/utils/range.js';
import { assertSafeXml } from '#fs/utils/xml.js';

function rng(seed = 0x9e3779b9) {
  let state = seed >>> 0;
  return () => {
    state ^= state << 13; state >>>= 0;
    state ^= state >>> 17; state >>>= 0;
    state ^= state << 5; state >>>= 0;
    return state / 0x100000000;
  };
}

test('deterministic URI fuzz never returns traversal or control characters', () => {
  const random = rng(0x524e4653);
  const alphabet = 'abcXYZ0123._-%/\\\u0000\u2024\u2215';
  for (let iteration = 0; iteration < 2000; iteration++) {
    let segment = '';
    const length = 1 + Math.floor(random() * 32);
    for (let index = 0; index < length; index++) segment += alphabet[Math.floor(random() * alphabet.length)];
    try {
      const parsed = parseURI(`local://local/${segment}`);
      assert.equal(parsed.path.includes('..'), false);
      assert.doesNotMatch(parsed.path, /[\u0000-\u001f\u007f]/);
      assert.doesNotMatch(parsed.path, /\\/);
    } catch (error) {
      assert.ok(error instanceof Error);
    }
  }
});

test('range object and HTTP header forms are equivalent across generated valid ranges', () => {
  const random = rng(12345);
  for (let iteration = 0; iteration < 1000; iteration++) {
    const size = 1 + Math.floor(random() * 100000);
    const start = Math.floor(random() * size);
    const end = start + Math.floor(random() * (size - start));
    const object = parseRangeHeader({ start, end }, size);
    const header = parseRangeHeader(rangeToHeader({ start, end }), size);
    assert.deepEqual(object, header);
  }
});

test('bounded XML fuzz accepts balanced shallow documents and rejects unsafe declarations', () => {
  for (let depth = 1; depth <= 16; depth++) {
    const xml = `${'<x>'.repeat(depth)}value${'</x>'.repeat(depth)}`;
    assert.doesNotThrow(() => assertSafeXml(xml, { maxDepth: 16, maxTags: 64 }));
  }
  for (const declaration of ['DOCTYPE', 'ENTITY', 'ELEMENT', 'ATTLIST', 'NOTATION']) {
    assert.throws(() => assertSafeXml(`<!${declaration} x><x/>`), /Unsafe XML/i);
  }
});
```

## Change 88: `src/fs/tests/rnfs-upgrade/http-client.test.js`

**File**: `src/fs/tests/rnfs-upgrade/http-client.test.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import { HttpClient } from '#fs/http/HttpClient.js';

async function body(stream) {
  const chunks = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks).toString('utf8');
}

async function server(handler) {
  const instance = http.createServer(handler);
  instance.listen(0, '127.0.0.1');
  await once(instance, 'listening');
  const address = instance.address();
  return {
    instance,
    url: `http://127.0.0.1:${address.port}`,
    close: async () => { instance.close(); await once(instance, 'close'); },
  };
}

function client(options = {}) {
  return new HttpClient({
    retries: 2,
    retryDelayMs: 1,
    maxRetryDelayMs: 2,
    network: { mode: 'compat', allowHttp: true, allowPrivateNetworks: true },
    ...options,
  });
}

test('HTTP client retries bounded safe reads and honors Retry-After classification', async (t) => {
  let requests = 0;
  const target = await server((_req, res) => {
    requests++;
    if (requests === 1) {
      res.writeHead(503, { 'retry-after': '0' });
      res.end('retry');
    } else {
      res.writeHead(200, { 'content-type': 'text/plain' });
      res.end('ok');
    }
  });
  t.after(target.close);
  const transport = client();
  t.after(() => transport.close());
  const result = await transport.request({ url: `${target.url}/object`, method: 'GET' });
  assert.equal(await body(result.res), 'ok');
  assert.equal(requests, 2);
});

test('HTTP client does not blindly retry an ambiguous streamed mutation', async (t) => {
  let requests = 0;
  const target = await server((req, _res) => {
    requests++;
    req.on('data', () => {});
    req.on('end', () => req.socket.destroy());
  });
  t.after(target.close);
  const transport = client();
  t.after(() => transport.close());
  await assert.rejects(
    transport.request({ url: `${target.url}/object`, method: 'PUT', body: Buffer.from('payload') }),
    /socket|reset|hang up|closed|ECONNRESET/i,
  );
  assert.equal(requests, 1);
});

test('HTTP client may retry a replayable idempotent write after an explicit server rejection', async (t) => {
  let requests = 0;
  const target = await server((req, res) => {
    requests++;
    req.resume();
    req.on('end', () => {
      if (requests === 1) { res.writeHead(503); res.end('retry'); }
      else { res.writeHead(200); res.end('stored'); }
    });
  });
  t.after(target.close);
  const transport = client();
  t.after(() => transport.close());
  const result = await transport.request({
    url: `${target.url}/object`,
    method: 'PUT',
    body: Buffer.from('payload'),
    idempotencyKey: 'op-1',
  });
  assert.equal(await body(result.res), 'stored');
  assert.equal(requests, 2);
});
```

## Change 89: `src/fs/tests/rnfs-upgrade/index.test.js`

**File**: `src/fs/tests/rnfs-upgrade/index.test.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';


export const created = [];

export function createRNFS(config = {}) {
  const instance = {
    config,
    _ready: false,
    mounts: new Map(Object.entries(config.mounts || {}).map(([name, mount]) => [name, {
      name,
      scheme: mount.scheme,
      driverName: mount.driver,
      config: mount,
      driver: {
        readOnly: mount.readOnly === true,
        capabilities: new Set(['read', 'write', 'stat', 'list']),
        closeCalled: false,
        close() { this.closeCalled = true; },
      },
    }])),
    async init() { this._ready = true; this.initCalled = true; return this; },
    async close() { this._ready = false; this.closeCalled = true; },
    snapshotMetrics() { return { counters: { ok: 1 }, gauges: {}, histograms: {} }; },
    prometheusMetrics() { return 'rawnode_fs_ok 1\n'; },
    async write(uri, input, opts) { this.lastWrite = { uri, input, opts }; return { ok: true, uri }; },
    async read(uri, opts) { this.lastRead = { uri, opts }; return null; },
    async remove(uri, opts) { this.lastRemove = { uri, opts }; return true; },
    async exists(uri) { this.lastExists = uri; return true; },
    async stat(uri) { return { uri, size: 0 }; },
    async list(uri) { return [{ uri }]; },
    async presign(uri, opts) { return { url: `signed:${uri}`, ...opts }; },
    async setMetadata(uri, patch) { return { uri, ...patch }; },
    async getMetadata(uri) { return { uri }; },
    async search(filter) { return [filter]; },
    on() {},
  };
  created.push(instance);
  return instance;
}
```

## Change 90: `src/fs/tests/rnfs-upgrade/memory-driver.test.js`

**File**: `src/fs/tests/rnfs-upgrade/memory-driver.test.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { createRNFS } from '#fs';

async function streamToString(stream) {
  let out = '';
  for await (const chunk of stream) out += chunk.toString();
  return out;
}

test('memory driver supports write/read/list/copy/move/remove', async () => {
  const fs = createRNFS({ mounts: { mem: { driver: 'memory' } }, audit: { enabled: false } });

  const written = await fs.write('memory://mem/docs/a.txt', 'hello memory', { contentType: 'text/plain' });
  assert.equal(written.metadata.size, 'hello memory'.length);

  assert.equal(await streamToString(await fs.read('memory://mem/docs/a.txt')), 'hello memory');
  assert.equal((await fs.stat('memory://mem/docs/a.txt')).type, 'file');

  const list = await fs.list('memory://mem/docs');
  assert.equal(list.items.some((item) => item.name === 'a.txt'), true);

  await fs.copy('memory://mem/docs/a.txt', 'memory://mem/docs/b.txt');
  assert.equal(await fs.exists('memory://mem/docs/b.txt'), true);

  await fs.move('memory://mem/docs/b.txt', 'memory://mem/docs/c.txt');
  assert.equal(await fs.exists('memory://mem/docs/b.txt'), false);
  assert.equal(await fs.exists('memory://mem/docs/c.txt'), true);

  await fs.remove('memory://mem/docs/c.txt');
  assert.equal(await fs.exists('memory://mem/docs/c.txt'), false);
  await fs.close();
});
```

## Change 91: `src/fs/tests/rnfs-upgrade/metadata-observability.test.js`

**File**: `src/fs/tests/rnfs-upgrade/metadata-observability.test.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  AuditLogger,
  MemoryMetadata,
  Metrics,
  createRNFS,
} from '#fs';

test('metadata records are bounded, cursor-paged, projected, and revision protected', async () => {
  const metadata = new MemoryMetadata({ maxSearchLimit: 2, maxRecordBytes: 4096, maxTags: 4 });
  for (const name of ['a', 'b', 'c']) {
    await metadata.upsert({
      uri: `memory://memory/${name}`,
      scheme: 'memory',
      mount: 'memory',
      path: `/${name}`,
      tenantId: 't1',
      tags: ['one'],
      customMeta: { safe: name },
    });
  }
  const first = await metadata.searchPage({ tenantId: 't1' }, { limit: 2, projection: ['uri', 'metadataRevision'] });
  assert.equal(first.items.length, 2);
  assert.equal(first.truncated, true);
  assert.ok(first.nextCursor);
  assert.deepEqual(Object.keys(first.items[0]).sort(), ['metadataRevision', 'uri']);
  const second = await metadata.searchPage({ tenantId: 't1' }, { limit: 2, cursor: first.nextCursor });
  assert.deepEqual(second.items.map((entry) => entry.uri), ['memory://memory/c']);

  const current = await metadata.getByURI('memory://memory/a');
  await assert.rejects(
    metadata.upsert({ ...current, customMeta: { safe: 'changed' } }, { expectedRevision: current.metadataRevision + 1 }),
    (error) => error.code === 'RNFS_METADATA_REVISION_CONFLICT',
  );
  const updated = await metadata.upsert({ ...current, customMeta: { safe: 'changed' } }, { expectedRevision: current.metadataRevision });
  assert.equal(updated.metadataRevision, current.metadataRevision + 1);

  const polluted = JSON.parse('{"uri":"memory://memory/x","scheme":"memory","mount":"memory","path":"/x","customMeta":{"__proto__":{"polluted":true}}}');
  await assert.rejects(metadata.upsert(polluted), /blocked|prototype|metadata/i);
  assert.equal({}.polluted, undefined);
  await metadata.close();
});

test('metrics drop excessive cardinality and ignore unsafe labels', () => {
  const metrics = new Metrics({ maxSeries: 16, allowedLabels: ['op'] });
  for (let index = 0; index < 40; index++) {
    metrics.inc('operations_total', 1, { op: `op-${index}`, uri: `secret://${index}` });
  }
  const snapshot = metrics.snapshot();
  assert.equal(snapshot.series, 16);
  assert.equal(snapshot.droppedSeries, 24);
  assert.doesNotMatch(metrics.prometheus(), /secret:\/\//);
});

test('audit logger redacts secrets, preserves a verifiable hash chain, and enforces event size', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'rnfs-audit-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const audit = new AuditLogger({ dir, maxEventBytes: 512, maxQueueItems: 2, maxQueueBytes: 2048 });
  await audit.append({
    type: 'write',
    uri: 'https://example.test/object?signature=top-secret',
    authorization: 'Bearer secret',
    nested: { privateKey: 'secret-key', safe: 'visible' },
  });
  await assert.rejects(audit.append({ type: 'oversize', value: 'x'.repeat(2000) }), /size limit|too large|exceed/i);
  await audit.close();
  const log = await readFile(path.join(dir, 'audit.log'), 'utf8');
  assert.doesNotMatch(log, /top-secret|Bearer secret|secret-key/);
  assert.match(log, /\?\[redacted\]/);
  assert.equal((await audit.verify()).ok, true);
});

test('post-object metadata failure becomes a partial commit with a reconciliation record', async () => {
  const failingMetadata = {
    async ensureIndexes() {},
    async getByURI() { return null; },
    async upsert() { throw Object.assign(new Error('metadata unavailable'), { code: 'MONGO_DOWN' }); },
    async removeByURI() { return false; },
    async search() { return []; },
    async health() { return { ok: false }; },
    async close() {},
  };
  const fs = createRNFS({
    audit: { enabled: false },
    metadata: failingMetadata,
    mounts: { memory: { driver: 'memory' } },
  });
  await assert.rejects(
    fs.write('memory://memory/partial.txt', 'committed'),
    (error) => error.code === 'RNFS_PARTIAL_COMMIT' && error.committed === true,
  );
  assert.equal((await fs.reconciliationStatus({ state: 'pending' })).length, 1);
  assert.equal(await fs.mounts.get('memory').driver.exists({ key: 'partial.txt' }), true);
  await fs.close();
});
```

## Change 92: `src/fs/tests/rnfs-upgrade/operation-engine.test.js`

**File**: `src/fs/tests/rnfs-upgrade/operation-engine.test.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import {
  AdmissionController,
  OperationContext,
  OperationExecutor,
  abortableSleep,
  createRNFS,
} from '#fs';

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

const turn = () => new Promise((resolve) => setImmediate(resolve));

test('admission control bounds concurrency, queue depth, queued bytes, and queued cancellation', async () => {
  const admission = new AdmissionController({
    maxConcurrent: 1,
    maxQueued: 1,
    maxInFlightBytes: 10,
    maxQueuedBytes: 10,
    defaultReservationBytes: 1,
  });
  const firstOperation = new OperationContext({ operation: 'first' });
  const first = await admission.acquire(firstOperation, { bytes: 5 });

  const controller = new AbortController();
  const queuedOperation = new OperationContext({ operation: 'queued', signal: controller.signal });
  const queued = admission.acquire(queuedOperation, { bytes: 5 });
  assert.equal(admission.snapshot().current.queued, 1);

  const rejectedOperation = new OperationContext({ operation: 'rejected' });
  await assert.rejects(admission.acquire(rejectedOperation, { bytes: 1 }), (error) => error.code === 'RNFS_ADMISSION_REJECTED');

  controller.abort(new Error('cancel queued'));
  await assert.rejects(queued, /cancel queued|aborted/i);
  assert.equal(admission.snapshot().current.queued, 0);
  first.release();
  assert.equal(admission.snapshot().current.inFlight, 0);
});

test('operation executor enforces total deadline and preserves caller context fields', async () => {
  const executor = new OperationExecutor({ defaultTimeoutMs: 25, maxConcurrent: 1 });
  await assert.rejects(
    executor.execute({
      name: 'slow',
      subject: 'memory://memory/slow',
      options: { correlationId: 'corr-1', requestId: 'req-1', tenantId: 'tenant-1' },
      run: async ({ deadline }) => abortableSleep(500, { deadline }),
    }),
    (error) => error.code === 'RNFS_DEADLINE_EXCEEDED',
  );
  const entry = executor.snapshot().history.at(-1);
  assert.equal(entry.correlationId, 'corr-1');
  assert.equal(entry.requestId, 'req-1');
  assert.equal(entry.tenantId, 'tenant-1');
  await executor.close();
});

test('read operation remains active until the returned stream is consumed', async () => {
  const fs = createRNFS({
    audit: { enabled: false },
    mounts: { memory: { driver: 'memory', maxBytes: 1024 * 1024 } },
  });
  await fs.write('memory://memory/lifecycle.txt', Readable.from(['stream-lifecycle']));
  const stream = await fs.read('memory://memory/lifecycle.txt');
  assert.equal(fs.executionSnapshot().active.length, 1);
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  await turn();
  assert.equal(Buffer.concat(chunks).toString(), 'stream-lifecycle');
  assert.equal(fs.executionSnapshot().active.length, 0);
  assert.equal(fs.executionSnapshot().history.at(-1).outcome, 'success');
  await fs.close();
});

test('queued RNFS operations abort without reaching the driver', async () => {
  const gate = deferred();
  let calls = 0;
  const driver = {
    name: 'blocking',
    capabilities: new Set(['read', 'write', 'exists', 'stat', 'list', 'remove', 'mkdir']),
    async init() {},
    async close() {},
    async write({ stream }) {
      calls++;
      for await (const _chunk of stream) {}
      await gate.promise;
      return { size: 1 };
    },
    async read() { return Readable.from(['x']); },
    async exists() { return false; },
    async stat() { return { type: 'file', size: 1 }; },
    async list() { return { items: [], nextCursor: null }; },
    async remove() { return true; },
    async mkdir() { return true; },
  };
  const fs = createRNFS({
    audit: { enabled: false },
    execution: { maxConcurrent: 1, maxQueued: 1, defaultReservationBytes: 1 },
    mounts: { block: { driver: 'memory', scheme: 'memory', instance: driver } },
  });
  const first = fs.write('memory://block/a', 'a', { contentLength: 1 });
  await turn();
  const controller = new AbortController();
  const second = fs.write('memory://block/b', 'b', { contentLength: 1, signal: controller.signal });
  await turn();
  controller.abort(new Error('queued cancellation'));
  await assert.rejects(second, /queued cancellation|aborted/i);
  assert.equal(calls, 1);
  gate.resolve();
  await first;
  await fs.close();
});
```

## Change 93: `src/fs/tests/rnfs-upgrade/policy.test.js`

**File**: `src/fs/tests/rnfs-upgrade/policy.test.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createRNFS } from '#fs';

test('policy denies delete for non-owner', async () => {
  const root = await fsp.mkdtemp(path.join(os.tmpdir(), 'rnfs-policy-'));
  const fs = createRNFS({
    mounts: { local: { driver: 'local', root } },
    audit: { enabled: false },
    policies: {
      defaultEffect: 'allow',
      rules: [
        {
          effect: 'deny',
          actions: ['delete'],
          when: ({ auth, metadata }) => metadata?.ownerId && auth.userId !== metadata.ownerId,
        },
      ],
    },
  });

  await fs.write('local://local/a.txt', 'owned', { authContext: { userId: 'u1' } });
  await assert.rejects(() => fs.remove('local://local/a.txt', { authContext: { userId: 'u2' } }), /Access denied/i);
  assert.equal(await fs.exists('local://local/a.txt', { authContext: { userId: 'u1' } }), true);
  await fs.remove('local://local/a.txt', { authContext: { userId: 'u1' } });
  await fs.close();
});
```

## Change 94: `src/fs/tests/rnfs-upgrade/provider-enterprise.test.js`

**File**: `src/fs/tests/rnfs-upgrade/provider-enterprise.test.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RNFSServiceProvider,
  Storage,
  FileSystem,
} from '#fs';

class FakeApplication {
  constructor(configuration) {
    this.container = this;
    this.rootPath = process.cwd();
    this.factories = new Map();
    this.instances = new Map();
    this.aliases = new Map();
    this.instance('app', this);
    this.instance('config', {
      get: (key, fallback) => key === 'filesystem' ? configuration : fallback,
    });
    this.instance('logger', { info() {}, warn() {}, error() {}, debug() {} });
  }

  singleton(key, factory) { this.factories.set(key, factory); return this; }
  instance(key, value) { this.instances.set(key, value); return this; }
  alias(alias, target) { this.aliases.set(alias, target); return this; }
  has(key) { return this.instances.has(key) || this.factories.has(key) || this.aliases.has(key); }
  resolve(key) {
    const canonical = this.aliases.get(key) || key;
    if (this.instances.has(canonical)) return this.instances.get(canonical);
    if (!this.factories.has(canonical)) throw new Error(`Missing binding ${canonical}`);
    const value = this.factories.get(canonical)(this);
    this.instances.set(canonical, value);
    return value;
  }
}

function configuration() {
  return {
    enabled: true,
    default: 'memory',
    failFast: true,
    audit: { enabled: false },
    health: { heartbeatMs: 1000, probe: false },
    metadata: { driver: 'memory' },
    tenancy: { enabled: true, prefix: 'tenants', pathStrategy: 'hashed' },
    mounts: { memory: { driver: 'memory', maxBytes: '2mb' } },
  };
}

test('canonical provider binds one engine and one storage manager across aliases and facades', async () => {
  const app = new FakeApplication(configuration());
  const provider = new RNFSServiceProvider(app);
  provider.register();

  const engine = app.resolve('fs');
  const manager = app.resolve('storage');
  for (const alias of ['rnfs', 'RNFS', 'filesystem', 'FileSystem']) assert.equal(app.resolve(alias), engine);
  for (const alias of ['Storage', 'files', 'Files', 'storage.manager']) assert.equal(app.resolve(alias), manager);
  assert.equal(app.fs(), engine);
  assert.equal(app.storage(), manager);
  assert.equal(app.disk('memory'), manager.disk('memory'));
  assert.equal(Storage.disk('memory'), manager.disk('memory'));
  assert.equal(FileSystem, FileSystem); // facade remains exported and loadable.

  await provider.boot({ startBackground: false });
  assert.equal(provider._healthTimer, null, 'finite invocation must not start health heartbeat');
  assert.equal((await provider.health()).availability, 'ready');

  await Storage.disk('memory').put('provider.txt', 'provider-ok');
  assert.equal(await Storage.disk('memory').getText('provider.txt', { maxBytes: 1024 }), 'provider-ok');

  await provider.teardown();
  await provider.teardown();
  assert.equal(provider._healthTimer, null);
});

test('hashed tenant namespaces do not collide for legacy-equivalent identifiers', () => {
  const app = new FakeApplication(configuration());
  const provider = new RNFSServiceProvider(app);
  provider.register();
  const first = app.storage().forTenant('acme/a').disk('memory').uri('x.txt');
  const second = app.storage().forTenant('acme?a').disk('memory').uri('x.txt');
  assert.notEqual(first, second);
  assert.match(first, /--[a-f0-9]{16}\//i);
});
```

## Change 95: `src/fs/tests/rnfs-upgrade/rawmongo-metadata.test.js`

**File**: `src/fs/tests/rnfs-upgrade/rawmongo-metadata.test.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { RawMongoMetadata } from '#fs';

class FakeCursor {
  constructor(rows) { this.rows = rows; this.maximum = Infinity; }
  sort() { this.rows.sort((a, b) => a.uri.localeCompare(b.uri)); return this; }
  limit(value) { this.maximum = value; return this; }
  async toArray() { return this.rows.slice(0, this.maximum); }
}

class FakeCollection {
  constructor(rows) { this.rows = rows; this.indexes = []; this.lastFind = null; }
  find(query, options) {
    this.lastFind = { query, options };
    let rows = this.rows.filter((row) => !query.uri?.$gt || row.uri > query.uri.$gt);
    if (options?.projection) {
      const projection = options.projection;
      rows = rows.map((row) => Object.fromEntries(Object.keys(projection).filter((key) => projection[key] && key in row).map((key) => [key, row[key]])));
    }
    return new FakeCursor(rows);
  }
  async createIndex(keys, options) { this.indexes.push({ keys, options }); return options.name; }
  async findOne(query) { return this.rows.find((row) => row.uri === query.uri) || null; }
}

test('RawMongo metadata search is bounded, cursor-based, and projection-safe', async () => {
  const collection = new FakeCollection([
    { uri: 'memory://m/a', tenantId: 't', size: 1 },
    { uri: 'memory://m/b', tenantId: 't', size: 2 },
    { uri: 'memory://m/c', tenantId: 't', size: 3 },
  ]);
  const metadata = new RawMongoMetadata({ client: { collection: () => collection }, maxSearchLimit: 2 });
  const first = await metadata.searchPage({ tenantId: 't' }, { limit: 2, projection: ['size'] });
  assert.deepEqual(first.items, [{ size: 1 }, { size: 2 }]);
  assert.equal(first.nextCursor, 'memory://m/b');
  assert.equal(first.truncated, true);
  assert.equal(collection.lastFind.options.projection.uri, 1, 'uri must be fetched internally for cursor construction');
  const second = await metadata.searchPage({ tenantId: 't' }, { cursor: first.nextCursor, limit: 2 });
  assert.deepEqual(second.items.map((row) => row.uri), ['memory://m/c']);
  assert.equal(second.truncated, false);
});

test('RawMongo metadata installs the required lookup and reconciliation indexes', async () => {
  const collection = new FakeCollection([]);
  const metadata = new RawMongoMetadata({ client: { collection: () => collection } });
  await metadata.ensureIndexes();
  const names = collection.indexes.map((entry) => entry.options.name);
  for (const name of [
    'rnfs_objects_uri',
    'rnfs_objects_inode',
    'rnfs_objects_tenant_mount_path',
    'rnfs_objects_owner_updated',
    'rnfs_objects_tags',
    'rnfs_objects_status_updated',
  ]) assert.ok(names.includes(name), `missing index ${name}`);
});
```

## Change 96: `src/fs/tests/rnfs-upgrade/rnfs.local.test.js`

**File**: `src/fs/tests/rnfs-upgrade/rnfs.local.test.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { Readable } from 'node:stream';
import { createRNFS } from '#fs';

async function tmpdir() {
  return fsp.mkdtemp(path.join(os.tmpdir(), 'rnfs-'));
}

test('local write/read/stat/list/copy/move/remove with streaming hash', async () => {
  const root = await tmpdir();
  const fs = createRNFS({ mounts: { local: { driver: 'local', root } }, audit: { enabled: false } });

  const payload = Buffer.from('hello enterprise rawnode');
  const res = await fs.write('local://local/docs/a.txt', Readable.from([payload]), { contentType: 'text/plain', metadata: { tags: ['docs'] } });
  assert.equal(res.hashes.sha256.length, 64);
  assert.equal(res.metadata.size, payload.length);

  const stream = await fs.read('local://local/docs/a.txt');
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  assert.equal(Buffer.concat(chunks).toString(), payload.toString());

  const stat = await fs.stat('local://local/docs/a.txt');
  assert.equal(stat.type, 'file');
  assert.equal(stat.size, payload.length);

  const list = await fs.list('local://local/docs');
  assert.equal(list.items[0].name, 'a.txt');

  await fs.copy('local://local/docs/a.txt', 'local://local/docs/b.txt');
  assert.equal(await fs.exists('local://local/docs/b.txt'), true);

  await fs.move('local://local/docs/b.txt', 'local://local/docs/c.txt');
  assert.equal(await fs.exists('local://local/docs/b.txt'), false);
  assert.equal(await fs.exists('local://local/docs/c.txt'), true);

  await fs.remove('local://local/docs/c.txt');
  assert.equal(await fs.exists('local://local/docs/c.txt'), false);
  await fs.close();
});

test('safe path rejects traversal and null byte', async () => {
  const root = await tmpdir();
  const fs = createRNFS({ mounts: { local: { driver: 'local', root } }, audit: { enabled: false } });
  await assert.rejects(() => fs.write('local://local/../escape.txt', 'x'), /Invalid filesystem URI|traversal|outside|Invalid path/i);
  await assert.rejects(() => fs.write('local://local/%00bad.txt', 'x'), /null bytes/i);
  await fs.close();
});
```

## Change 97: `src/fs/tests/rnfs-upgrade/s3-compatible-driver.test.js`

**File**: `src/fs/tests/rnfs-upgrade/s3-compatible-driver.test.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DigitalOceanSpacesDriver,
  CloudflareR2Driver,
  WasabiDriver,
  BackblazeB2Driver,
  MinioDriver,
  resolveS3CompatibleProvider,
} from '#fs/drivers/index.js';

const credentials = { accessKeyId: 'test-key', secretAccessKey: 'test-secret' };

test('DigitalOcean Spaces driver normalizes endpoint and virtual-host style', () => {
  const d = new DigitalOceanSpacesDriver({ bucket: 'assets', region: 'nyc3', credentials });
  assert.equal(d.provider, 'digitalocean');
  assert.equal(d.endpoint, 'nyc3.digitaloceanspaces.com');
  assert.equal(d.forcePathStyle, false);
});

test('Cloudflare R2 driver uses account endpoint and path style', () => {
  const d = new CloudflareR2Driver({ bucket: 'assets', accountId: 'abc123', credentials });
  assert.equal(d.provider, 'cloudflare-r2');
  assert.equal(d.region, 'auto');
  assert.equal(d.endpoint, 'abc123.r2.cloudflarestorage.com');
  assert.equal(d.forcePathStyle, true);
});

test('Wasabi and Backblaze B2 endpoints are provider presets', () => {
  const wasabi = new WasabiDriver({ bucket: 'assets', region: 'us-east-2', credentials });
  assert.equal(wasabi.endpoint, 's3.us-east-2.wasabisys.com');

  const b2 = new BackblazeB2Driver({ bucket: 'assets', region: 'us-west-004', credentials });
  assert.equal(b2.endpoint, 's3.us-west-004.backblazeb2.com');
  assert.equal(b2.forcePathStyle, true);
});

test('MinIO accepts custom http endpoint and preserves protocol on presigned URLs', () => {
  const minio = new MinioDriver({ bucket: 'assets', endpoint: 'http://127.0.0.1:9000', region: 'us-east-1', credentials });
  assert.equal(minio.endpoint, '127.0.0.1:9000');
  assert.equal(minio.protocol, 'http');
  assert.equal(minio.forcePathStyle, true);
  assert.match(minio.presign({ method: 'GET', key: 'a.txt' }).url, /^http:\/\/127\.0\.0\.1:9000\/assets\/a\.txt\?/);
});

test('provider resolver exposes normalized config', () => {
  const out = resolveS3CompatibleProvider({ provider: 'spaces', bucket: 'x', region: 'sfo3', credentials });
  assert.equal(out.provider, 'digitalocean');
  assert.equal(out.endpoint, 'sfo3.digitaloceanspaces.com');
});
```

## Change 98: `src/fs/tests/rnfs-upgrade/s3-compatible.test.js`

**File**: `src/fs/tests/rnfs-upgrade/s3-compatible.test.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { createRNFS } from '#fs';
import { normalizeS3CompatibleOptions } from '#fs/drivers/index.js';

const creds = { accessKeyId: 'ak_test', secretAccessKey: 'sk_test' };

test('S3-compatible provider aliases normalize common object stores without network calls', async () => {
  const fs = createRNFS({
    audit: { enabled: false },
    mounts: {
      spaces: { driver: 'spaces', bucket: 'assets', region: 'nyc3', credentials: creds },
      r2: { driver: 'r2', bucket: 'assets', accountId: 'account123', credentials: creds },
      wasabi: { driver: 'wasabi', bucket: 'assets', region: 'us-east-1', credentials: creds },
      b2: { driver: 'backblaze-b2', bucket: 'assets', region: 'us-west-004', credentials: creds },
      linode: { driver: 'linode', bucket: 'assets', region: 'us-east-1', credentials: creds },
      vultr: { driver: 'vultr', bucket: 'assets', region: 'ewr1', credentials: creds },
      scaleway: { driver: 'scaleway', bucket: 'assets', region: 'fr-par', credentials: creds },
      minio: { driver: 'minio', bucket: 'assets', endpoint: 'http://127.0.0.1:9000', credentials: creds },
    },
  });

  assert.equal(fs.mounts.get('spaces').driver.endpoint, 'nyc3.digitaloceanspaces.com');
  assert.equal(fs.mounts.get('spaces').driver.forcePathStyle, false);
  assert.equal(fs.mounts.get('r2').driver.endpoint, 'account123.r2.cloudflarestorage.com');
  assert.equal(fs.mounts.get('r2').driver.region, 'auto');
  assert.equal(fs.mounts.get('r2').driver.forcePathStyle, true);
  assert.equal(fs.mounts.get('wasabi').driver.endpoint, 's3.us-east-1.wasabisys.com');
  assert.equal(fs.mounts.get('b2').driver.endpoint, 's3.us-west-004.backblazeb2.com');
  assert.equal(fs.mounts.get('linode').driver.endpoint, 'us-east-1.linodeobjects.com');
  assert.equal(fs.mounts.get('vultr').driver.endpoint, 'ewr1.vultrobjects.com');
  assert.equal(fs.mounts.get('scaleway').driver.endpoint, 's3.fr-par.scw.cloud');

  const minio = fs.mounts.get('minio').driver;
  assert.equal(minio.endpoint, '127.0.0.1:9000');
  assert.equal(minio.protocol, 'http');
  assert.equal(minio.forcePathStyle, true);
  assert.match(minio.presign({ method: 'GET', key: 'avatars/a.png' }).url, /^http:\/\/127\.0\.0\.1:9000\/assets\/avatars\/a\.png\?/);

  await fs.close();
});

test('S3-compatible normalizer accepts top-level credential aliases', () => {
  const cfg = normalizeS3CompatibleOptions({
    provider: 'digital-ocean-spaces',
    bucket: 'assets',
    region: 'sfo3',
    key: 'access',
    secret: 'secret',
  });

  assert.equal(cfg.provider, 'digitalocean');
  assert.equal(cfg.endpoint, 'sfo3.digitaloceanspaces.com');
  assert.equal(cfg.protocol, 'https');
  assert.equal(cfg.credentials.accessKeyId, 'access');
  assert.equal(cfg.credentials.secretAccessKey, 'secret');
});
```

## Change 99: `src/fs/tests/rnfs-upgrade/security-hardening.test.js`

**File**: `src/fs/tests/rnfs-upgrade/security-hardening.test.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  NetworkPolicy,
  createRNFS,
  parseURI,
} from '#fs';
import { assertSafeXml, parseObjectListXml } from '#fs/utils/xml.js';

test('URI parser rejects malformed, encoded, and double-encoded traversal', () => {
  for (const uri of [
    'local://local/../escape',
    'local://local/%2e%2e/escape',
    'local://local/%252e%252e/escape',
    'local://local/%00bad',
    'local://local/%E0%A4%A',
  ]) assert.throws(() => parseURI(uri), /RNFS|URI|path|traversal|null|percent|decode/i);
  assert.equal(parseURI('local://local/docs/a.txt').path, '/docs/a.txt');
});

test('XML parser rejects entity declarations, depth bombs, oversized lists, and decodes safe object listings', () => {
  assert.throws(() => assertSafeXml('<!DOCTYPE x [<!ENTITY y "z">]><x>&y;</x>'), /Unsafe XML/i);
  assert.throws(() => assertSafeXml('<a><b><c>x</c></b></a>', { maxDepth: 2 }), /depth/i);
  assert.throws(() => parseObjectListXml('<List><Contents><Key>a</Key></Contents><Contents><Key>b</Key></Contents></List>', { maxItems: 1 }), /maxItems|exceeded/i);
  const parsed = parseObjectListXml('<List><Contents><Key>a&amp;b.txt</Key><Size>3</Size><ETag>"abc"</ETag></Contents></List>');
  assert.deepEqual(parsed.items[0], {
    key: 'a&b.txt', name: 'a&b.txt', type: 'file', size: 3, etag: 'abc', lastModified: null, storageClass: null,
  });
});

test('strict network policy rejects private resolution and pins an approved public address', async () => {
  const privatePolicy = new NetworkPolicy({
    mode: 'strict',
    lookup: async () => [{ address: '127.0.0.1', family: 4 }],
  });
  await assert.rejects(privatePolicy.authorize('https://objects.example.test/file'), (error) => error.code === 'RNFS_NETWORK_PRIVATE_ADDRESS_DENIED');
  await assert.rejects(privatePolicy.authorize('http://objects.example.test/file'), (error) => error.code === 'RNFS_NETWORK_PROTOCOL_DENIED');

  const publicPolicy = new NetworkPolicy({
    mode: 'strict',
    allowedHosts: ['*.example.test'],
    lookup: async () => [
      { address: '93.184.216.34', family: 4 },
      { address: '93.184.216.35', family: 4 },
    ],
  });
  const authorization = await publicPolicy.authorize('https://cdn.example.test/object');
  assert.equal(authorization.address, '93.184.216.34');
  await new Promise((resolve, reject) => authorization.lookup('cdn.example.test', {}, (error, address, family) => {
    if (error) return reject(error);
    assert.equal(address, '93.184.216.34');
    assert.equal(family, 4);
    resolve();
  }));
});

test('local driver rejects symlink mount escape and honors no-overwrite atomically', async (t) => {
  const root = await fsp.mkdtemp(path.join(os.tmpdir(), 'rnfs-secure-root-'));
  const outside = await fsp.mkdtemp(path.join(os.tmpdir(), 'rnfs-secure-outside-'));
  t.after(async () => {
    await fsp.rm(root, { recursive: true, force: true });
    await fsp.rm(outside, { recursive: true, force: true });
  });
  await fsp.symlink(outside, path.join(root, 'escape'));
  const fs = createRNFS({ audit: { enabled: false }, mounts: { local: { driver: 'local', root, followSymlinks: false } } });
  await assert.rejects(fs.write('local://local/escape/pwn.txt', 'x'), /symlink|outside|escape|unsafe/i);
  assert.equal(await fsp.stat(path.join(outside)).then(() => true), true);
  await fs.write('local://local/existing.txt', 'one');
  await assert.rejects(fs.write('local://local/existing.txt', 'two', { overwrite: false }), /exist|precondition|conflict/i);
  assert.equal(await fs.getText('local://local/existing.txt', { maxBytes: 32 }), 'one');
  await fs.close();
});
```

## Change 100: `src/fs/tests/rnfs-upgrade/types/public-api.ts`

**File**: `src/fs/tests/rnfs-upgrade/types/public-api.ts`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```ts
import createRNFS, { RNFS, Storage, StorageCapability, type OperationOptions } from 'rawnode-fs';
import { LocalDriver } from 'rawnode-fs/drivers';
import { createTestRNFS, collectStream } from 'rawnode-fs/testing';

const options: OperationOptions = { timeoutMs: 1000, range: { start: 0, end: 3 } };
const fs: RNFS = createRNFS({ mounts: { memory: { driver: 'memory' } } });
const testFs: RNFS = createTestRNFS();
void fs.read('memory://memory/a', options).then((stream) => collectStream(stream, { maxBytes: 1024 }));
void fs.write('memory://memory/a', new Uint8Array([1, 2, 3]));
void fs.getText('memory://memory/a', { maxBytes: 1024 });
void Storage.disk('memory').put('a', 'value');
const local = new LocalDriver({ root: '/tmp/rnfs-types' });
local.supports(StorageCapability.READ);
void testFs.close();
```
