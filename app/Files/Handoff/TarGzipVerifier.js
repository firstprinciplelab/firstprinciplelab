'use strict';

import { createGunzip } from 'node:zlib';
import { createHash } from 'node:crypto';
import { FileIntegrityError } from '../Errors/FileErrors.js';

function text(buffer, start, length) {
  return buffer.subarray(start, start + length).toString('utf8').replace(/\0.*$/s, '').trim();
}
function octal(buffer, start, length) {
  const value = text(buffer, start, length).replace(/[^0-7]/g, '');
  return value ? parseInt(value, 8) : 0;
}
function safeName(name) {
  if (!name || name.startsWith('/') || name.includes('\0') || name.split('/').some((part) => part === '..')) {
    throw new FileIntegrityError('Unsafe path in handoff archive.');
  }
  return name;
}
function verifyHeaderChecksum(header) {
  const expected = octal(header, 148, 8);
  const copy = Buffer.from(header);
  copy.fill(0x20, 148, 156);
  const actual = copy.reduce((sum, byte) => sum + byte, 0);
  if (expected !== actual) throw new FileIntegrityError('Invalid TAR header checksum.');
}

class ByteReader {
  constructor(iterable) {
    this.iterator = iterable[Symbol.asyncIterator]();
    this.buffer = Buffer.alloc(0);
    this.done = false;
  }
  async fill(minimum) {
    while (this.buffer.length < minimum && !this.done) {
      const next = await this.iterator.next();
      if (next.done) { this.done = true; break; }
      const chunk = Buffer.from(next.value);
      this.buffer = this.buffer.length ? Buffer.concat([this.buffer, chunk]) : chunk;
    }
  }
  async readExact(size) {
    await this.fill(size);
    if (this.buffer.length < size) throw new FileIntegrityError('Truncated handoff archive.');
    const output = this.buffer.subarray(0, size);
    this.buffer = this.buffer.subarray(size);
    return output;
  }
  async consume(size, callback) {
    let remaining = size;
    while (remaining > 0) {
      if (!this.buffer.length) await this.fill(1);
      if (!this.buffer.length) throw new FileIntegrityError('Truncated handoff archive content.');
      const length = Math.min(remaining, this.buffer.length);
      const part = this.buffer.subarray(0, length);
      this.buffer = this.buffer.subarray(length);
      remaining -= length;
      await callback(part);
    }
  }
}

export class TarGzipVerifier {
  constructor(options = {}) {
    this.maxEntries = Math.max(1, Number(options.maxEntries || 10_000));
    this.maxManifestBytes = Math.max(1_024, Number(options.maxManifestBytes || 4 * 1024 * 1024));
    this.maxExpandedBytes = Math.max(1_024, Number(options.maxExpandedBytes || 16 * 1024 * 1024 * 1024));
  }

  async verify(stream, options = {}) {
    const gunzip = createGunzip();
    stream.pipe(gunzip);
    const reader = new ByteReader(gunzip);
    const entries = new Map();
    let expandedBytes = 0;
    let manifestBuffer = null;

    while (entries.size < this.maxEntries) {
      const header = await reader.readExact(512);
      if (header.every((byte) => byte === 0)) break;
      verifyHeaderChecksum(header);
      const base = text(header, 0, 100);
      const prefix = text(header, 345, 155);
      const name = safeName(prefix ? `${prefix}/${base}` : base);
      const size = octal(header, 124, 12);
      const type = text(header, 156, 1) || '0';
      if (type !== '0') throw new FileIntegrityError(`Unsupported TAR entry type '${type}'.`);
      if (entries.has(name)) throw new FileIntegrityError(`Duplicate TAR entry '${name}'.`);
      expandedBytes += size;
      if (expandedBytes > this.maxExpandedBytes) {
        throw new FileIntegrityError('Expanded handoff archive exceeds the configured limit.');
      }

      const hash = createHash('sha256');
      const chunks = [];
      await reader.consume(size, async (chunk) => {
        hash.update(chunk);
        if (name === 'manifest.json') {
          const collected = chunks.reduce((total, item) => total + item.length, 0) + chunk.length;
          if (collected > this.maxManifestBytes) {
            throw new FileIntegrityError('Handoff manifest exceeds the configured limit.');
          }
          chunks.push(Buffer.from(chunk));
        }
      });
      const padding = (512 - (size % 512)) % 512;
      if (padding) await reader.readExact(padding);
      entries.set(name, Object.freeze({ name, bytes: size, sha256: hash.digest('hex') }));
      if (name === 'manifest.json') manifestBuffer = Buffer.concat(chunks);
    }

    if (entries.size >= this.maxEntries) throw new FileIntegrityError('Handoff archive exceeds the entry limit.');
    if (!manifestBuffer) throw new FileIntegrityError('Handoff archive does not contain manifest.json.');
    let manifest;
    try { manifest = JSON.parse(manifestBuffer.toString('utf8')); }
    catch (error) { throw new FileIntegrityError('Handoff manifest is not valid JSON.', { cause: error }); }
    const manifestFingerprint = createHash('sha256').update(manifestBuffer).digest('hex');
    if (options.expectedManifestFingerprint && manifestFingerprint !== options.expectedManifestFingerprint) {
      throw new FileIntegrityError('Handoff manifest fingerprint mismatch.');
    }

    for (const file of manifest.files || []) {
      const archiveName = safeName(`files/${file.assetId}/${file.filename}`);
      const entry = entries.get(archiveName);
      if (!entry) throw new FileIntegrityError(`Handoff file '${archiveName}' is missing.`);
      if (Number(entry.bytes) !== Number(file.bytes)) {
        throw new FileIntegrityError(`Handoff size mismatch for '${archiveName}'.`);
      }
      if (String(entry.sha256) !== String(file.sha256)) {
        throw new FileIntegrityError(`Handoff digest mismatch for '${archiveName}'.`);
      }
    }

    return Object.freeze({
      status: 'PASS',
      manifest: Object.freeze(manifest),
      manifestFingerprint,
      entries: Object.freeze([...entries.values()]),
      expandedBytes,
    });
  }
}

export default TarGzipVerifier;
