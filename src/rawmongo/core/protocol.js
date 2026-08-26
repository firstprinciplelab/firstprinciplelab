'use strict';

import BSON from '#bson';
import { crc32c } from './crc32c.js';
import { RawMongoProtocolError } from '../errors.js';

export const OP_MSG = 2013;
export const OP_MSG_FLAGS = Object.freeze({ CHECKSUM_PRESENT: 1 << 0, MORE_TO_COME: 1 << 1, EXHAUST_ALLOWED: 1 << 16 });
const DEFAULT_SLAB_BYTES = 64 * 1024;
const MAX_SLAB_BYTES = 256 * 1024;
const DEFAULT_MAX_MESSAGE = 64 * 1024 * 1024;
const DEFAULT_MAX_BSON = 16 * 1024 * 1024;
const DEFAULT_MAX_IDENTIFIER = 1024;
const DEFAULT_MAX_SECTIONS = 128;
const DEFAULT_MAX_SEQUENCE_DOCUMENTS = 100_000;
const DEFAULT_MAX_IDENTIFIER_DEPTH = 32;
const REQUIRED_FLAG_MASK = 0x0000ffff;
const KNOWN_REQUIRED_FLAGS = OP_MSG_FLAGS.CHECKSUM_PRESENT | OP_MSG_FLAGS.MORE_TO_COME;
const BLOCKED_PATH_PARTS = new Set(['__proto__', 'prototype', 'constructor']);

export function isIovec(value) {
  return value !== null && typeof value === 'object' && value.__iovec === 1 && Array.isArray(value.parts);
}

class BufferReader {
  constructor(buffer) { this.b = buffer; this.o = 0; }
  peekInt32LE() { this._need(4); return this.b.readInt32LE(this.o); }
  readInt32LE() { const value = this.peekInt32LE(); this.o += 4; return value; }
  readUInt32LE() { this._need(4); const value = this.b.readUInt32LE(this.o); this.o += 4; return value; }
  readUInt8() { this._need(1); return this.b[this.o++]; }
  readBytes(n) { this._need(n); const output = this.b.subarray(this.o, this.o + n); this.o += n; return output; }
  skip(n) { this._need(n); this.o += n; }
  _need(n) { if (!Number.isSafeInteger(n) || n < 0 || this.o + n > this.b.length) throw new RawMongoProtocolError('Protocol: truncated message'); }
}

function crcParts(value, seed) {
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) return crc32c(value, seed);
  if (isIovec(value)) {
    let output = seed;
    for (const part of value.parts) output = crc32c(part, output);
    return output;
  }
  throw new RawMongoProtocolError('Protocol: checksum reader received an unsupported byte view.');
}

/** Reader decorator that computes CRC-32C over consumed wire bytes. */
class CrcTrackingReader {
  constructor(reader) { this.reader = reader; this.crc = 0; this.enabled = true; this.scratch = Buffer.allocUnsafe(4); }
  _update(value) { if (this.enabled) this.crc = crcParts(value, this.crc); }
  peekInt32LE() { return this.reader.peekInt32LE(); }
  readInt32LE() { const value = this.reader.readInt32LE(); this.scratch.writeInt32LE(value, 0); this._update(this.scratch); return value; }
  readUInt32LE() { const value = this.reader.readUInt32LE(); this.scratch.writeUInt32LE(value, 0); this._update(this.scratch); return value; }
  readUInt8() { const value = this.reader.readUInt8(); if (this.enabled) { this.scratch[0] = value; this.crc = crc32c(this.scratch.subarray(0, 1), this.crc); } return value; }
  readBytes(length) { const value = this.reader.readBytes(length); this._update(value); return value; }
  skip(length) { const value = this.reader.readBytes(length); this._update(value); }
  suspend() { this.enabled = false; return this.crc >>> 0; }
}

function int32(value, name = 'value') {
  if (!Number.isInteger(value) || value < -0x80000000 || value > 0x7fffffff) throw new RawMongoProtocolError(`Protocol: ${name} must be a signed int32`);
  return value;
}
function validateDocumentSequenceIdentifier(value, options = {}) {
  const identifier = String(value || '');
  const bytes = Buffer.byteLength(identifier, 'utf8');
  const maximumBytes = Math.max(1, Number(options.maxBytes) || DEFAULT_MAX_IDENTIFIER);
  const maximumDepth = Math.max(1, Number(options.maxDepth) || DEFAULT_MAX_IDENTIFIER_DEPTH);
  if (!identifier || bytes > maximumBytes || identifier.includes('\0')) {
    throw new RawMongoProtocolError('Protocol: invalid document-sequence identifier');
  }
  const parts = identifier.split('.');
  if (parts.some((part) => !part)) throw new RawMongoProtocolError('Protocol: invalid document-sequence identifier path');
  if (parts.length > maximumDepth) throw new RawMongoProtocolError(`Protocol: document-sequence identifier depth exceeds ${maximumDepth}`);
  for (const part of parts) {
    if (BLOCKED_PATH_PARTS.has(part)) throw new RawMongoProtocolError(`Protocol: unsafe document-sequence path component [${part}]`);
  }
  return identifier;
}
function documentPathAssign(body, identifier, documents, { append = true, maxDepth = DEFAULT_MAX_IDENTIFIER_DEPTH } = {}) {
  const parts = String(identifier || '').split('.').filter(Boolean);
  if (!parts.length) return;
  if (parts.length > maxDepth) throw new RawMongoProtocolError(`Protocol: document-sequence identifier depth exceeds ${maxDepth}`);
  for (const part of parts) {
    if (BLOCKED_PATH_PARTS.has(part)) throw new RawMongoProtocolError(`Protocol: unsafe document-sequence path component [${part}]`);
  }
  let cursor = body;
  for (let i = 0; i < parts.length - 1; i++) {
    const part = parts[i];
    if (!cursor[part] || typeof cursor[part] !== 'object' || Array.isArray(cursor[part])) cursor[part] = Object.create(null);
    cursor = cursor[part];
  }
  const final = parts.at(-1);
  if (append && Array.isArray(cursor[final]) && cursor[final] !== documents) cursor[final].push(...documents);
  else cursor[final] = documents;
}
function materializeValue(value, protocol) {
  if (Buffer.isBuffer(value) || isIovec(value)) return BSON.deserialize(protocol._ensureBsonBuffer(value));
  return value;
}

/** Stateless OP_MSG codec with strict bounds and lazy document-sequence support. */
export class WireProtocol {
  constructor(options = {}) {
    this.requestCounter = 0;
    this.maxMessageSizeBytes = Number(options.maxMessageSizeBytes) || DEFAULT_MAX_MESSAGE;
    this.maxBsonObjectSize = Number(options.maxBsonObjectSize) || DEFAULT_MAX_BSON;
    this.maxIdentifierBytes = Number(options.maxIdentifierBytes) || DEFAULT_MAX_IDENTIFIER;
    this.maxSections = Math.max(1, Number(options.maxSections) || DEFAULT_MAX_SECTIONS);
    this.maxSequenceDocuments = Math.max(1, Number(options.maxSequenceDocuments) || DEFAULT_MAX_SEQUENCE_DOCUMENTS);
    this.maxIdentifierDepth = Math.max(1, Number(options.maxIdentifierDepth) || DEFAULT_MAX_IDENTIFIER_DEPTH);
    this.verifyChecksum = options.verifyChecksum === true;
    this.requireChecksum = options.requireChecksum === true;
    this.strictFlags = options.strictFlags === true;
    this.segmentedWire = options.segmentedWire !== false;
    this.segmentedThresholdBytes = Math.max(0, Number(options.segmentedThresholdBytes) || 64 * 1024);
    this._segmentedCodec = null;
    if (this.segmentedWire && typeof BSON.createRawMongoCodec === 'function') {
      try {
        this._segmentedCodec = BSON.createRawMongoCodec({
          maxMessageSizeBytes: this.maxMessageSizeBytes,
          maxBsonObjectSize: this.maxBsonObjectSize,
          maxWriteBatchSize: options.maxWriteBatchSize,
        });
      } catch { this._segmentedCodec = null; }
    }
    this._idScratch = Buffer.allocUnsafe(Math.min(this.maxIdentifierBytes, DEFAULT_MAX_IDENTIFIER));
    this._slab = null;
    this._slabOffset = 0;
  }

  nextRequestId() {
    this.requestCounter = (this.requestCounter + 1) & 0x7fffffff;
    if (this.requestCounter === 0) this.requestCounter = 1;
    return this.requestCounter;
  }

  encode(command, options = {}) {
    if (!command || typeof command !== 'object' || Array.isArray(command)) throw new RawMongoProtocolError('Protocol: command must be an object');
    const requestId = int32(options.wireRequestId ?? options.requestId ?? this.nextRequestId(), 'requestId');
    const responseTo = int32(options.responseTo ?? 0, 'responseTo');
    const section0 = BSON.serialize(command);
    if (section0.length < 5 || section0.length > this.maxBsonObjectSize) throw new RawMongoProtocolError(`Protocol: command BSON size ${section0.length} exceeds limit ${this.maxBsonObjectSize}`);

    const sequences = [];
    if (Array.isArray(options.sequences)) {
      for (const entry of options.sequences) if (entry?.identifier && Array.isArray(entry.documents)) sequences.push(entry);
    }
    if (Array.isArray(options.documents) && options.documents.length && options.identifier) sequences.push({ identifier: options.identifier, documents: options.documents });

    if (this._segmentedCodec && sequences.length <= 1 && options.contiguous !== true) {
      const sequence = sequences[0] || null;
      let estimated = 0;
      try { estimated = typeof BSON.calculateObjectSize === 'function' ? BSON.calculateObjectSize(command) : 0; } catch {}
      const useSegmented = sequence || estimated >= this.segmentedThresholdBytes || options.segmented === true;
      if (useSegmented) {
        try {
          return this._segmentedCodec.encodeOpMsg(command, {
            requestId,
            responseTo,
            documents: sequence?.documents || [],
            identifier: sequence?.identifier || options.identifier || 'documents',
            moreToCome: options.moreToCome === true,
            exhaustAllowed: options.exhaustAllowed === true,
            checksumPresent: options.checksum === true,
            leased: options.leased !== false,
            bsonOptions: options.bsonOptions,
          });
        } catch (error) {
          if (options.segmented === true) throw error;
          // Compatibility fallback: the canonical contiguous encoder remains an
          // independent conformance path when a segmented codec is unavailable.
        }
      }
    }

    const encodedSequences = [];
    let sequenceBytes = 0;
    for (const sequence of sequences) {
      const identifierText = validateDocumentSequenceIdentifier(sequence.identifier, { maxBytes: this.maxIdentifierBytes, maxDepth: this.maxIdentifierDepth });
      const identifier = Buffer.from(identifierText, 'utf8');
      const documents = sequence.documents.map((document) => {
        const bytes = BSON.serialize(document);
        if (bytes.length < 5 || bytes.length > this.maxBsonObjectSize) throw new RawMongoProtocolError(`Protocol: sequence document BSON size ${bytes.length} exceeds limit ${this.maxBsonObjectSize}`);
        return bytes;
      });
      const size = 4 + identifier.length + 1 + documents.reduce((sum, bytes) => sum + bytes.length, 0);
      encodedSequences.push({ identifier, documents, size });
      sequenceBytes += 1 + size;
    }

    const checksum = options.checksum === true;
    const messageLength = 16 + 4 + 1 + section0.length + sequenceBytes + (checksum ? 4 : 0);
    if (messageLength > this.maxMessageSizeBytes) throw new RawMongoProtocolError(`Protocol: message size ${messageLength} exceeds limit ${this.maxMessageSizeBytes}`);
    const buffer = Buffer.allocUnsafe(messageLength);
    let offset = 0;
    buffer.writeInt32LE(messageLength, offset); offset += 4;
    buffer.writeInt32LE(requestId, offset); offset += 4;
    buffer.writeInt32LE(responseTo, offset); offset += 4;
    buffer.writeInt32LE(OP_MSG, offset); offset += 4;
    let flags = 0;
    if (checksum) flags |= OP_MSG_FLAGS.CHECKSUM_PRESENT;
    if (options.moreToCome) flags |= OP_MSG_FLAGS.MORE_TO_COME;
    if (options.exhaustAllowed) flags |= OP_MSG_FLAGS.EXHAUST_ALLOWED;
    buffer.writeUInt32LE(flags >>> 0, offset); offset += 4;
    buffer[offset++] = 0;
    section0.copy(buffer, offset); offset += section0.length;

    for (const sequence of encodedSequences) {
      buffer[offset++] = 1;
      buffer.writeInt32LE(sequence.size, offset); offset += 4;
      sequence.identifier.copy(buffer, offset); offset += sequence.identifier.length;
      buffer[offset++] = 0;
      for (const document of sequence.documents) { document.copy(buffer, offset); offset += document.length; }
    }
    if (checksum) buffer.writeUInt32LE(crc32c(buffer.subarray(0, offset)), offset);
    return buffer;
  }

  decodeFromReader(reader, expectedLength, options = {}) {
    const verifyChecksum = options.verifyChecksum ?? this.verifyChecksum;
    const checksumReader = verifyChecksum ? new CrcTrackingReader(reader) : null;
    if (checksumReader) reader = checksumReader;
    const msgLength = reader.readInt32LE();
    if (expectedLength != null && msgLength !== expectedLength) throw new RawMongoProtocolError(`Protocol: message length mismatch (header=${msgLength}, framed=${expectedLength})`);
    if (msgLength < 20 || msgLength > (options.maxMessageSizeBytes || this.maxMessageSizeBytes)) throw new RawMongoProtocolError(`Protocol: invalid message length ${msgLength}`);
    const requestId = reader.readInt32LE();
    const responseTo = reader.readInt32LE();
    const opCode = reader.readInt32LE();
    if (opCode !== OP_MSG) throw new RawMongoProtocolError(`Protocol: unsupported OpCode ${opCode}; expected OP_MSG (${OP_MSG})`);
    const flags = reader.readUInt32LE();
    const hasChecksum = (flags & OP_MSG_FLAGS.CHECKSUM_PRESENT) !== 0;
    const unknownRequired = (flags & REQUIRED_FLAG_MASK) & ~KNOWN_REQUIRED_FLAGS;
    if ((options.strictFlags ?? this.strictFlags) && unknownRequired !== 0) {
      throw new RawMongoProtocolError(`Protocol: unknown required OP_MSG flags 0x${unknownRequired.toString(16)}`);
    }
    if ((options.requireChecksum ?? this.requireChecksum) && !hasChecksum) {
      throw new RawMongoProtocolError('Protocol: checksum is required by the active RawMongo profile.');
    }
    let remaining = msgLength - 20 - (hasChecksum ? 4 : 0);
    if (remaining < 0) throw new RawMongoProtocolError(`Protocol: invalid message length ${msgLength}`);

    let body = null;
    const pending = [];
    const sequences = Object.create(null);
    let sectionCount = 0;
    let sequenceDocumentCount = 0;
    while (remaining > 0) {
      sectionCount++;
      if (sectionCount > (options.maxSections || this.maxSections)) throw new RawMongoProtocolError(`Protocol: OP_MSG section count exceeds ${options.maxSections || this.maxSections}`);
      const kind = reader.readUInt8(); remaining -= 1;
      if (kind === 0) {
        if (remaining < 4) throw new RawMongoProtocolError('Protocol: truncated Kind 0 section');
        const size = reader.peekInt32LE();
        if (size < 5 || size > remaining || size > this.maxBsonObjectSize) throw new RawMongoProtocolError(`Protocol: invalid BSON size ${size}`);
        const bytes = reader.readBytes(size); remaining -= size;
        const document = BSON.deserialize(this._ensureBsonBuffer(bytes));
        if (body !== null) throw new RawMongoProtocolError('Protocol: OP_MSG contains multiple Kind 0 bodies');
        body = document;
        for (const sequence of pending) documentPathAssign(body, sequence.identifier, sequence.documents, { maxDepth: options.maxIdentifierDepth || this.maxIdentifierDepth });
        pending.length = 0;
        continue;
      }
      if (kind === 1) {
        if (remaining < 4) throw new RawMongoProtocolError('Protocol: truncated Kind 1 section');
        const sectionSize = reader.readInt32LE(); remaining -= 4;
        if (sectionSize < 5 || sectionSize - 4 > remaining) throw new RawMongoProtocolError(`Protocol: invalid document-sequence size ${sectionSize}`);
        let sectionRemaining = sectionSize - 4;
        const identifierInfo = this._readCStringIdentifier(reader, sectionRemaining);
        sectionRemaining -= identifierInfo.bytesRead; remaining -= identifierInfo.bytesRead;
        const documents = [];
        while (sectionRemaining > 0) {
          if (sectionRemaining < 4) throw new RawMongoProtocolError('Protocol: truncated BSON in document sequence');
          const size = reader.peekInt32LE();
          if (size < 5 || size > sectionRemaining || size > this.maxBsonObjectSize) throw new RawMongoProtocolError(`Protocol: invalid document size ${size}`);
          documents.push(reader.readBytes(size));
          sequenceDocumentCount++;
          if (sequenceDocumentCount > (options.maxSequenceDocuments || this.maxSequenceDocuments)) {
            throw new RawMongoProtocolError(`Protocol: document-sequence count exceeds ${options.maxSequenceDocuments || this.maxSequenceDocuments}`);
          }
          sectionRemaining -= size; remaining -= size;
        }
        const identifier = validateDocumentSequenceIdentifier(identifierInfo.identifier, { maxBytes: this.maxIdentifierBytes, maxDepth: options.maxIdentifierDepth || this.maxIdentifierDepth });
        if (Array.isArray(sequences[identifier])) sequences[identifier].push(...documents);
        else sequences[identifier] = documents;
        if (body) documentPathAssign(body, identifier, documents, { maxDepth: options.maxIdentifierDepth || this.maxIdentifierDepth });
        else pending.push({ identifier, documents });
        continue;
      }
      throw new RawMongoProtocolError(`Protocol: unknown section kind ${kind}`);
    }
    let checksum = null;
    if (hasChecksum) {
      const actual = checksumReader?.suspend?.();
      checksum = reader.readUInt32LE();
      if (verifyChecksum && actual !== checksum) {
        throw new RawMongoProtocolError(`Protocol: CRC-32C checksum mismatch (expected=${checksum}, actual=${actual})`);
      }
    }
    const output = { ...(body || {}), requestId, responseTo, flags };
    Object.defineProperty(output, 'documentSequences', { value: sequences, enumerable: false, configurable: true });
    if (checksum != null) Object.defineProperty(output, 'checksum', { value: checksum, enumerable: false, configurable: true });
    return output;
  }

  decode(buffer, options = {}) {
    if (!Buffer.isBuffer(buffer)) throw new RawMongoProtocolError('Protocol: buffer must be a Buffer');
    if (buffer.length < 20) throw new RawMongoProtocolError('Protocol: message too short');
    const flags = buffer.readUInt32LE(16);
    const verifyChecksum = options.verifyChecksum ?? this.verifyChecksum;
    if ((flags & OP_MSG_FLAGS.CHECKSUM_PRESENT) && verifyChecksum) {
      if (buffer.length < 24) throw new RawMongoProtocolError('Protocol: checksum flag on truncated message');
      const expected = buffer.readUInt32LE(buffer.length - 4);
      const actual = crc32c(buffer.subarray(0, buffer.length - 4));
      if (actual !== expected) throw new RawMongoProtocolError(`Protocol: CRC-32C checksum mismatch (expected=${expected}, actual=${actual})`);
    }
    // A contiguous buffer can be verified in one CRC pass. Disable the
    // incremental reader checksum here so the common path does not hash the
    // same message twice; chunked socket readers still use incremental CRC.
    const message = this.decodeFromReader(
      new BufferReader(buffer),
      buffer.length,
      verifyChecksum ? { ...options, verifyChecksum: false } : options,
    );
    return options.lazyDocuments === true ? message : this.materializeCursorBatches(message);
  }

  materializeCursorBatches(message) {
    if (!message || typeof message !== 'object') return message;
    const sequences = message.documentSequences;
    if (sequences) {
      for (const identifier of Object.keys(sequences)) {
        const documents = sequences[identifier];
        for (let i = 0; i < documents.length; i++) documents[i] = materializeValue(documents[i], this);
        documentPathAssign(message, identifier, documents, { append: false, maxDepth: this.maxIdentifierDepth });
      }
    }
    const cursor = message.cursor;
    if (cursor && typeof cursor === 'object') {
      if (Array.isArray(cursor.firstBatch)) cursor.firstBatch = this._materializeBatch(cursor.firstBatch);
      if (Array.isArray(cursor.nextBatch)) cursor.nextBatch = this._materializeBatch(cursor.nextBatch);
    }
    return message;
  }

  negotiate(hello = {}) {
    if (Number.isFinite(hello.maxMessageSizeBytes) && hello.maxMessageSizeBytes > 0) this.maxMessageSizeBytes = hello.maxMessageSizeBytes;
    if (Number.isFinite(hello.maxBsonObjectSize) && hello.maxBsonObjectSize > 0) this.maxBsonObjectSize = hello.maxBsonObjectSize;
    this._segmentedCodec?.negotiate?.(hello);
    return Object.freeze({ maxMessageSizeBytes: this.maxMessageSizeBytes, maxBsonObjectSize: this.maxBsonObjectSize });
  }

  async close() {
    await this._segmentedCodec?.close?.();
    this._segmentedCodec = null;
  }

  _materializeBatch(batch) {
    for (let i = 0; i < batch.length; i++) batch[i] = materializeValue(batch[i], this);
    return batch;
  }

  _readCStringIdentifier(reader, maxBytes) {
    const limit = Math.min(maxBytes, this.maxIdentifierBytes + 1);
    if (limit <= 0) throw new RawMongoProtocolError('Protocol: missing document-sequence identifier');
    let scratch = this._idScratch;
    if (scratch.length < limit) scratch = this._idScratch = Buffer.allocUnsafe(Math.min(limit, this.maxIdentifierBytes));
    let length = 0;
    while (length < limit) {
      const byte = reader.readUInt8();
      if (byte === 0) {
        if (length === 0) throw new RawMongoProtocolError('Protocol: empty document-sequence identifier');
        return { identifier: scratch.subarray(0, length).toString('utf8'), bytesRead: length + 1 };
      }
      if (length >= this.maxIdentifierBytes) throw new RawMongoProtocolError(`Protocol: document-sequence identifier exceeds ${this.maxIdentifierBytes} bytes`);
      scratch[length++] = byte;
    }
    throw new RawMongoProtocolError('Protocol: unterminated document-sequence identifier');
  }

  _ensureBsonBuffer(view) {
    if (Buffer.isBuffer(view)) return view;
    if (isIovec(view)) return this._coalesceIovecToScratch(view);
    throw new RawMongoProtocolError('Protocol: expected BSON buffer view');
  }

  _coalesceIovecToScratch(iovec) {
    const size = Number(iovec.length) >>> 0;
    if (size === 0) return Buffer.allocUnsafe(0);
    if (size > this.maxBsonObjectSize) throw new RawMongoProtocolError(`Protocol: BSON iovec exceeds ${this.maxBsonObjectSize} bytes`);
    if (size > MAX_SLAB_BYTES) {
      const output = Buffer.allocUnsafe(size); let offset = 0;
      for (const part of iovec.parts) { Buffer.from(part).copy(output, offset); offset += part.length; }
      return output;
    }
    let slab = this._slab; let offset = this._slabOffset | 0;
    if (!slab || offset + size > slab.length) { slab = Buffer.allocUnsafe(Math.max(size, DEFAULT_SLAB_BYTES)); this._slab = slab; offset = 0; }
    const output = slab.subarray(offset, offset + size); this._slabOffset = offset + size;
    let cursor = 0; for (const part of iovec.parts) { Buffer.from(part).copy(output, cursor); cursor += part.length; }
    return output;
  }
}

export default WireProtocol;
