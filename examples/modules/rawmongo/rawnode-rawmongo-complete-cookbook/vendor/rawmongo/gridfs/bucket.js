'use strict';

import { PassThrough, Readable, Writable } from 'node:stream';
import { createHash, randomUUID } from 'node:crypto';
import BSON from '#bson';
import { Deadline } from '../core/deadline.js';
import { RawMongoAbortError, RawMongoCursorError, RawMongoWriteError } from '../errors.js';

const { ObjectId, Binary } = BSON;
const DEFAULT_CHUNK_SIZE = 255 * 1024;
const HASH_ALGORITHMS = new Set(['sha1', 'sha256', 'sha384', 'sha512', 'md5']);

function asBuffer(value) {
  if (Buffer.isBuffer(value)) return value;
  if (value instanceof Uint8Array) return Buffer.from(value.buffer, value.byteOffset, value.byteLength);
  if (value?.buffer && (Buffer.isBuffer(value.buffer) || value.buffer instanceof Uint8Array)) return asBuffer(value.buffer);
  return Buffer.from(value || []);
}

function throwIfAborted(signal, message = 'GridFS operation aborted.') {
  if (signal?.aborted) throw new RawMongoAbortError(message, { phase: 'gridfs' });
}

class ChunkQueue {
  constructor() { this.parts = []; this.offset = 0; this.length = 0; }
  push(chunk) { const value = asBuffer(chunk); if (value.length) { this.parts.push(value); this.length += value.length; } }
  take(size) {
    if (size > this.length) return null;
    if (this.parts.length === 1 && this.offset === 0 && this.parts[0].length === size) {
      this.length = 0; return this.parts.shift();
    }
    const output = Buffer.allocUnsafe(size);
    let written = 0;
    while (written < size) {
      const head = this.parts[0];
      const available = head.length - this.offset;
      const count = Math.min(size - written, available);
      head.copy(output, written, this.offset, this.offset + count);
      written += count; this.offset += count; this.length -= count;
      if (this.offset === head.length) { this.parts.shift(); this.offset = 0; }
    }
    return output;
  }
  drain() { return this.length ? this.take(this.length) : Buffer.alloc(0); }
  clear() { this.parts.length = 0; this.offset = 0; this.length = 0; }
}

/**
 * Production GridFS implementation with bounded batching, cancellation,
 * integrity verification, incomplete-upload recovery, and proper stream
 * backpressure. Existing method names and return types remain stable.
 */
export class GridFSBucket {
  constructor(db, options = {}) {
    if (!db || typeof db.collection !== 'function') throw new TypeError('GridFSBucket requires a Db instance.');
    this.db = db;
    this.bucketName = options.bucketName || 'fs';
    this.chunkSize = Math.max(1024, Number(options.chunkSize || DEFAULT_CHUNK_SIZE) | 0);
    this.filesCollection = db.collection(`${this.bucketName}.files`);
    this.chunksCollection = db.collection(`${this.bucketName}.chunks`);
    this._indexesEnsured = false;
    this._indexPromise = null;
    this.ensureIndexesOnWrite = options.ensureIndexesOnWrite !== false;
    this.options = {
      uploadBatchSize: Math.max(1, Number(options.uploadBatchSize || 8) | 0),
      uploadBatchBytes: Math.max(
        this.chunkSize,
        Number(options.uploadBatchBytes || db.client?.options?.gridFSMaxBatchBytes || 8 * 1024 * 1024) | 0,
      ),
      trackIncompleteUploads: options.trackIncompleteUploads !== false,
      verifyDownloads: options.verifyDownloads !== false,
      ...options,
    };
  }

  _emit(event, payload = {}) {
    this.db?.client?.emit?.(event, { bucket: this.bucketName, ...payload });
  }

  async ensureIndexes() {
    if (this._indexesEnsured) return true;
    if (this._indexPromise) return this._indexPromise;
    this._indexPromise = (async () => {
      await this.filesCollection.createIndex({ filename: 1, uploadDate: 1 }, { name: 'filename_1_uploadDate_1' });
      await this.filesCollection.createIndex({ uploadStatus: 1, uploadStartedAt: 1 }, { name: 'uploadStatus_1_uploadStartedAt_1', sparse: true });
      await this.chunksCollection.createIndex({ files_id: 1, n: 1 }, { unique: true, name: 'files_id_1_n_1' });
      this._indexesEnsured = true;
      return true;
    })().finally(() => { this._indexPromise = null; });
    return this._indexPromise;
  }

  openUploadStream(filename, options = {}) { return this.openUploadStreamWithId(new ObjectId(), filename, options); }

  openUploadStreamWithId(id, filename, options = {}) {
    if (filename == null) throw new TypeError('GridFS filename is required.');
    const bucket = this;
    const chunkSize = Math.max(1024, Number(options.chunkSize || this.chunkSize) | 0);
    const maxBatchBytes = Math.max(
      chunkSize,
      Number(options.maxBatchBytes || this.options.uploadBatchBytes || chunkSize) | 0,
    );
    const batchSize = Math.max(1, Math.min(
      Number(options.batchSize || this.options.uploadBatchSize) | 0,
      Math.max(1, Math.floor(maxBatchBytes / chunkSize)),
    ));
    const queue = new ChunkQueue();
    const hashAlgorithm = options.hashAlgorithm || 'sha256';
    const hash = options.disableHash === true ? null : createHash(hashAlgorithm);
    const deadline = Deadline.from(options, options.timeoutMS || 0);
    const uploadId = options.uploadId || randomUUID();
    const maxBytes = options.maxBytes == null ? 0 : Math.max(0, Number(options.maxBytes));
    let chunkIndex = 0;
    let totalLength = 0;
    let started = false;
    let finalized = false;
    let failed = false;

    const initialFile = {
      _id: id,
      length: 0,
      chunkSize,
      uploadDate: null,
      filename: String(filename),
      metadata: options.metadata || null,
      uploadStatus: 'uploading',
      uploadId,
      uploadStartedAt: new Date(),
    };

    const start = async () => {
      if (started) return;
      deadline.throwIfExpired('gridfsUploadStart');
      throwIfAborted(options.signal);
      if (bucket.ensureIndexesOnWrite) await bucket.ensureIndexes();
      if (bucket.options.trackIncompleteUploads && options.trackIncomplete !== false) {
        await bucket.filesCollection.insertOne(initialFile, options.writeOptions || {});
      }
      started = true;
      bucket._emit('gridfsUploadStarted', { id, filename: String(filename), uploadId, chunkSize });
    };

    const insertChunks = async (chunks) => {
      if (!chunks.length) return;
      deadline.throwIfExpired('gridfsUploadChunk');
      throwIfAborted(options.signal);
      const docs = chunks.map((data) => ({ files_id: id, n: chunkIndex++, data: new Binary(data) }));
      if (docs.length === 1 || typeof bucket.chunksCollection.insertMany !== 'function') {
        for (const doc of docs) await bucket.chunksCollection.insertOne(doc, options.writeOptions || {});
      } else {
        await bucket.chunksCollection.insertMany(docs, { ordered: true, ...(options.writeOptions || {}) });
      }
    };

    const flush = async (includePartial = false) => {
      const chunks = [];
      while (queue.length >= chunkSize && chunks.length < batchSize) chunks.push(queue.take(chunkSize));
      if (includePartial && queue.length && chunks.length < batchSize) chunks.push(queue.drain());
      await insertChunks(chunks);
      if (queue.length >= chunkSize || (includePartial && queue.length)) await flush(includePartial);
    };

    const cleanup = async () => {
      queue.clear();
      await Promise.allSettled([
        bucket.chunksCollection.deleteMany({ files_id: id }),
        bucket.filesCollection.deleteOne({ _id: id, uploadId }),
      ]);
    };

    const stream = new Writable({
      highWaterMark: Math.max(chunkSize, Number(options.highWaterMark || chunkSize * 2)),
      write(chunk, _encoding, callback) {
        (async () => {
          if (failed || finalized) throw new RawMongoWriteError('GridFS upload is no longer writable.', { phase: 'gridfsUpload' });
          await start();
          deadline.throwIfExpired('gridfsUploadWrite');
          throwIfAborted(options.signal);
          const value = asBuffer(chunk);
          if (maxBytes && totalLength + value.length > maxBytes) {
            throw new RawMongoWriteError(`GridFS upload exceeds maxBytes ${maxBytes}.`, { phase: 'gridfsUpload' });
          }
          totalLength += value.length;
          hash?.update(value);
          queue.push(value);
          await flush(false);
        })().then(() => callback(), async (error) => {
          failed = true;
          bucket._emit('gridfsUploadFailed', { id, filename: String(filename), uploadId, error });
          await cleanup(); callback(error);
        });
      },
      final(callback) {
        (async () => {
          if (failed) throw new RawMongoWriteError('GridFS upload already failed.', { phase: 'gridfsUpload' });
          await start();
          await flush(true);
          const digest = hash ? hash.digest('hex') : null;
          const fileDocument = {
            ...initialFile,
            length: totalLength,
            uploadDate: new Date(),
            uploadStatus: 'complete',
            completedAt: new Date(),
            metadata: digest ? {
              ...(initialFile.metadata || {}),
              [hashAlgorithm]: digest,
              integrity: { algorithm: hashAlgorithm, digest },
            } : initialFile.metadata,
          };
          const tracked = bucket.options.trackIncompleteUploads && options.trackIncomplete !== false;
          if (tracked) {
            const result = await bucket.filesCollection.updateOne(
              { _id: id, uploadId, uploadStatus: 'uploading' },
              { $set: fileDocument, $unset: { uploadStartedAt: '' } },
              options.writeOptions || {},
            );
            if (Number(result?.matchedCount ?? result?.n ?? 0) !== 1) throw new RawMongoWriteError('GridFS upload metadata ownership was lost.', { phase: 'gridfsUpload' });
          } else {
            const result = await bucket.filesCollection.insertOne(fileDocument, options.writeOptions || {});
            if (result?.acknowledged === false) throw new RawMongoWriteError('GridFS file metadata insert was not acknowledged.', { phase: 'gridfsUpload' });
          }
          finalized = true;
          stream.gridFSFile = fileDocument;
          stream.emit('file', fileDocument);
          bucket._emit('gridfsUploadCompleted', {
            id, filename: String(filename), uploadId, length: totalLength,
            chunks: chunkIndex, hashAlgorithm, digest,
          });
        })().then(() => callback(), async (error) => {
          failed = true;
          bucket._emit('gridfsUploadFailed', { id, filename: String(filename), uploadId, error });
          await cleanup(); callback(error);
        });
      },
      destroy(error, callback) {
        (async () => {
          if (!finalized && (failed || error || options.cleanupOnAbort !== false)) await cleanup();
        })().then(() => callback(error), (cleanupError) => callback(error || cleanupError));
      },
    });

    stream.id = id;
    stream.filename = String(filename);
    stream.uploadId = uploadId;
    const onAbort = () => stream.destroy(new RawMongoAbortError('GridFS upload aborted.', { phase: 'gridfsUpload' }));
    options.signal?.addEventListener?.('abort', onAbort, { once: true });
    stream.once('close', () => options.signal?.removeEventListener?.('abort', onAbort));
    return stream;
  }

  openDownloadStream(id, options = {}) {
    const bucket = this;
    const start = Math.max(0, Number(options.start || 0) | 0);
    const end = options.end == null ? null : Math.max(start, Number(options.end) | 0);
    const deadline = Deadline.from(options, options.timeoutMS || 0);
    let cursor = null;
    let file = null;
    let expectedChunk = 0;
    let emittedBytes = 0;
    let totalRawBytes = 0;
    let reading = false;
    let ended = false;
    let digest = null;

    const stream = new Readable({
      highWaterMark: Math.max(16 * 1024, Number(options.highWaterMark || 64 * 1024)),
      read() {
        if (reading || ended) return;
        reading = true;
        void pump(this).finally(() => { reading = false; });
      },
      destroy(error, callback) {
        Promise.resolve(cursor?.close?.()).catch(() => {}).finally(() => callback(error));
      },
    });

    async function initialize() {
      deadline.throwIfExpired('gridfsDownloadStart');
      throwIfAborted(options.signal, 'GridFS download aborted.');
      file = await bucket.filesCollection.findOne({ _id: id, ...(options.includeIncomplete ? {} : { uploadStatus: { $ne: 'uploading' } }) });
      if (!file) throw new RawMongoCursorError(`FileNotFound: ${id}`, { phase: 'gridfsDownload' });
      if (start >= Number(file.length || 0) && Number(file.length || 0) > 0) { ended = true; return; }
      expectedChunk = Math.floor(start / file.chunkSize);
      cursor = bucket.chunksCollection.find({ files_id: id, n: { $gte: expectedChunk } }, options.readOptions || {}).sort({ n: 1 });
      if (bucket.options.verifyDownloads && options.verify !== false && start === 0 && end == null) {
        const declared = file.metadata?.integrity;
        const algorithm = String(options.hashAlgorithm || declared?.algorithm || '').toLowerCase()
          || Array.from(HASH_ALGORITHMS).find((key) => typeof file.metadata?.[key] === 'string');
        const expected = declared?.digest || file.metadata?.[algorithm];
        if (algorithm && expected && HASH_ALGORITHMS.has(algorithm)) {
          digest = { algorithm, expected: String(expected), hash: createHash(algorithm) };
        }
      }
      stream.gridFSFile = file;
      stream.emit('file', file);
      bucket._emit('gridfsDownloadStarted', { id, filename: file.filename, length: file.length, start, end });
    }

    async function finish(target) {
      if (ended) return;
      ended = true;
      if (options.verify !== false && start === 0 && end == null) {
        if (totalRawBytes !== Number(file.length || 0)) {
          throw new RawMongoCursorError(`GridFS length mismatch: expected ${file.length}, received ${totalRawBytes}.`, { phase: 'gridfsDownload' });
        }
        if (digest) {
          const actual = digest.hash.digest('hex');
          if (actual !== digest.expected) throw new RawMongoCursorError(`GridFS ${digest.algorithm} checksum mismatch.`, { phase: 'gridfsDownload' });
        }
      }
      await cursor?.close?.();
      bucket._emit('gridfsDownloadCompleted', {
        id, filename: file?.filename, emittedBytes, sourceBytes: totalRawBytes, verified: !!digest,
      });
      target.push(null);
    }

    async function pump(target) {
      try {
        if (!file) await initialize();
        if (ended) return target.push(null);
        while (!ended) {
          deadline.throwIfExpired('gridfsDownloadRead');
          throwIfAborted(options.signal, 'GridFS download aborted.');
          const chunk = await cursor.next();
          if (!chunk) { await finish(target); return; }
          if (Number(chunk.n) !== expectedChunk) {
            throw new RawMongoCursorError(`GridFS chunk sequence mismatch: expected ${expectedChunk}, received ${chunk.n}.`, { phase: 'gridfsDownload' });
          }
          expectedChunk++;
          const payload = asBuffer(chunk.data);
          const isLast = (Number(chunk.n) + 1) * file.chunkSize >= file.length;
          if (!isLast && payload.length !== file.chunkSize) {
            throw new RawMongoCursorError(`GridFS chunk ${chunk.n} has invalid size ${payload.length}; expected ${file.chunkSize}.`, { phase: 'gridfsDownload' });
          }
          totalRawBytes += payload.length;
          digest?.hash.update(payload);
          const chunkStart = Number(chunk.n) * file.chunkSize;
          if (end != null && chunkStart > end) { await finish(target); return; }
          const from = Math.max(0, start - chunkStart);
          const to = end == null ? payload.length : Math.min(payload.length, end - chunkStart + 1);
          if (to <= from) continue;
          const output = payload.subarray(from, to);
          emittedBytes += output.length;
          if (options.maxBytes && emittedBytes > Number(options.maxBytes)) {
            throw new RawMongoCursorError(`GridFS download exceeded maxBytes ${options.maxBytes}.`, { phase: 'gridfsDownload' });
          }
          if (!target.push(output)) return;
          if (end != null && chunkStart + to - 1 >= end) { await finish(target); return; }
        }
      } catch (error) {
        bucket._emit('gridfsDownloadFailed', { id, filename: file?.filename, error });
        target.destroy(error);
      }
    }

    const onAbort = () => stream.destroy(new RawMongoAbortError('GridFS download aborted.', { phase: 'gridfsDownload' }));
    options.signal?.addEventListener?.('abort', onAbort, { once: true });
    stream.once('close', () => options.signal?.removeEventListener?.('abort', onAbort));
    return stream;
  }

  openDownloadStreamByName(filename, options = {}) {
    const output = new PassThrough({ highWaterMark: Number(options.highWaterMark || 64 * 1024) });
    let inner = null;
    void (async () => {
      const revision = Number(options.revision ?? -1);
      const sortOrder = revision < 0 ? -1 : 1;
      const skip = revision < 0 ? Math.max(0, Math.abs(revision) - 1) : Math.max(0, revision);
      const cursor = this.filesCollection.find({ filename, ...(options.includeIncomplete ? {} : { uploadStatus: { $ne: 'uploading' } }) }).sort({ uploadDate: sortOrder }).skip(skip).limit(1);
      try {
        const file = await cursor.next();
        if (!file) throw new RawMongoCursorError(`FileNotFound: ${filename}`, { phase: 'gridfsDownload' });
        inner = this.openDownloadStream(file._id, options);
        inner.once('file', (value) => output.emit('file', value));
        inner.pipe(output);
      } finally { await cursor.close?.().catch?.(() => {}); }
    })().catch((error) => output.destroy(error));
    output.once('close', () => inner?.destroy?.());
    return output;
  }

  async delete(id, options = {}) {
    const file = await this.filesCollection.findOne({ _id: id }, options);
    if (!file) throw new RawMongoCursorError(`FileNotFound: ${id}`, { phase: 'gridfsDelete' });
    await this.chunksCollection.deleteMany({ files_id: id }, options);
    await this.filesCollection.deleteOne({ _id: id }, options);
    return true;
  }

  async rename(id, newName, options = {}) {
    const result = await this.filesCollection.updateOne({ _id: id }, { $set: { filename: String(newName) } }, options);
    if (Number(result?.matchedCount ?? result?.n ?? 0) === 0) throw new RawMongoCursorError(`FileNotFound: ${id}`, { phase: 'gridfsRename' });
    return result;
  }

  find(filter = {}, options = {}) { return this.filesCollection.find(filter, options); }

  async verify(id, options = {}) {
    const stream = this.openDownloadStream(id, { ...options, verify: true });
    let bytes = 0;
    for await (const chunk of stream) bytes += chunk.length;
    return { ok: true, id, bytes, file: stream.gridFSFile || null };
  }

  async cleanupIncomplete(options = {}) {
    const before = options.before instanceof Date ? options.before : new Date(Date.now() - Number(options.olderThanMS || 60 * 60 * 1000));
    const cursor = this.filesCollection.find({ uploadStatus: 'uploading', uploadStartedAt: { $lte: before } });
    const removed = [];
    try {
      for await (const file of cursor) {
        if (!options.dryRun) {
          await this.chunksCollection.deleteMany({ files_id: file._id });
          await this.filesCollection.deleteOne({ _id: file._id, uploadStatus: 'uploading' });
        }
        removed.push(file._id);
        if (options.limit && removed.length >= Number(options.limit)) break;
      }
    } finally { await cursor.close?.(); }
    return { ok: true, dryRun: options.dryRun === true, removed, count: removed.length };
  }

  async findOrphanedChunks(options = {}) {
    const cursor = this.chunksCollection.aggregate([
      { $group: { _id: '$files_id', chunks: { $sum: 1 }, bytes: { $sum: { $binarySize: '$data' } } } },
      { $lookup: { from: `${this.bucketName}.files`, localField: '_id', foreignField: '_id', as: 'file' } },
      { $match: { file: { $size: 0 } } },
      { $project: { file: 0 } },
      ...(options.limit ? [{ $limit: Number(options.limit) }] : []),
    ], options);
    return cursor.toArray();
  }

  async inspect(id, options = {}) {
    const file = await this.filesCollection.findOne({ _id: id }, options.readOptions || {});
    if (!file) throw new RawMongoCursorError(`FileNotFound: ${id}`, { phase: 'gridfsInspect' });
    const cursor = this.chunksCollection.find({ files_id: id }, options.readOptions || {}).sort({ n: 1 });
    const chunks = [];
    try { for await (const chunk of cursor) chunks.push(chunk); }
    finally { await cursor.close?.(); }

    const expectedCount = file.length === 0 ? 0 : Math.ceil(Number(file.length) / Number(file.chunkSize));
    const seen = new Set();
    const duplicates = [];
    const invalidSizes = [];
    let bytes = 0;
    for (const chunk of chunks) {
      const index = Number(chunk.n);
      if (seen.has(index)) duplicates.push(index);
      seen.add(index);
      const size = asBuffer(chunk.data).length;
      bytes += size;
      const expectedSize = index === expectedCount - 1
        ? Number(file.length) - Number(file.chunkSize) * Math.max(0, expectedCount - 1)
        : Number(file.chunkSize);
      if (size !== expectedSize) invalidSizes.push({ n: index, size, expectedSize });
    }
    const missing = [];
    for (let index = 0; index < expectedCount; index++) if (!seen.has(index)) missing.push(index);
    return {
      ok: missing.length === 0 && duplicates.length === 0 && invalidSizes.length === 0 && bytes === Number(file.length),
      file, expectedCount, actualCount: chunks.length, bytes, expectedBytes: Number(file.length),
      missing, duplicates, invalidSizes,
    };
  }

  async repair(options = {}) {
    const dryRun = options.dryRun !== false;
    const incomplete = await this.cleanupIncomplete({ ...options, dryRun });
    const orphaned = await this.findOrphanedChunks(options);
    let removedOrphans = 0;
    if (!dryRun) {
      for (const item of orphaned) {
        const result = await this.chunksCollection.deleteMany({ files_id: item._id });
        removedOrphans += Number(result?.deletedCount ?? result?.n ?? 0);
      }
    }
    const result = { ok: true, dryRun, incomplete, orphaned, removedOrphans };
    this._emit('gridfsRepairCompleted', result);
    return result;
  }

  async drop(options = {}) {
    await this.filesCollection.drop(options).catch(() => {});
    await this.chunksCollection.drop(options).catch(() => {});
    this._indexesEnsured = false;
  }
}
