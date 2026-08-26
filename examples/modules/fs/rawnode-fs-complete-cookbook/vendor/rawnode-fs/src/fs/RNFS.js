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
