'use strict';

const { Buffer } = require('node:buffer');
const { WireMessage } = require('./WireMessage');
const { crc32c } = require('./Crc32c');
const {
  BSONLimitError,
  BSONMalformedDocumentError,
} = require('../../errors');

const OP_MSG = 2013;
const FLAG_CHECKSUM_PRESENT = 1 << 0;
const FLAG_MORE_TO_COME = 1 << 1;
const FLAG_EXHAUST_ALLOWED = 1 << 16;

function asBuffer(input) {
  if (Buffer.isBuffer(input)) return input;
  if (input instanceof Uint8Array) {
    return Buffer.from(input.buffer, input.byteOffset, input.byteLength);
  }
  if (input instanceof ArrayBuffer || input instanceof SharedArrayBuffer) {
    return Buffer.from(input);
  }
  throw new TypeError('RawMongo BSON input must be Buffer, Uint8Array, or ArrayBuffer');
}

function safePositiveInteger(value, fallback) {
  return Number.isSafeInteger(value) && value > 0 ? value : fallback;
}

class RawMongoBsonCodec {
  constructor(runtime, options = {}) {
    if (!runtime || typeof runtime.serialize !== 'function') {
      throw new TypeError('RawMongoBsonCodec requires a BSON runtime');
    }

    this.ownsRuntime = runtime.profile?.name !== 'rawmongo';
    this.runtime = this.ownsRuntime
      ? runtime.withProfile('rawmongo', options.profile || {})
      : runtime;

    this.limits = {
      maxBsonObjectSize: safePositiveInteger(
        options.maxBsonObjectSize,
        this.runtime.profile.limits.maxDocumentBytes,
      ),
      maxMessageSizeBytes: safePositiveInteger(
        options.maxMessageSizeBytes,
        this.runtime.profile.limits.maxMessageBytes,
      ),
      maxWriteBatchSize: safePositiveInteger(options.maxWriteBatchSize, 100_000),
    };
    this.requestCounter = 0;
  }

  nextRequestId() {
    this.requestCounter = (this.requestCounter + 1) & 0x7fffffff;
    return this.requestCounter || ++this.requestCounter;
  }

  negotiate(hello = {}) {
    for (const key of ['maxBsonObjectSize', 'maxMessageSizeBytes', 'maxWriteBatchSize']) {
      const value = Number(hello[key]);
      if (Number.isSafeInteger(value) && value > 0) this.limits[key] = value;
    }
    return Object.freeze({ ...this.limits });
  }

  #assertDocumentSize(byteLength) {
    if (byteLength > this.limits.maxBsonObjectSize) {
      throw new BSONLimitError('RawMongo BSON document exceeds negotiated server maximum', {
        code: 'RAWMONGO_MAX_BSON_OBJECT_SIZE_EXCEEDED',
        expected: this.limits.maxBsonObjectSize,
        actual: byteLength,
      });
    }
  }

  encodeDocument(document, options = {}) {
    const bytes = this.runtime.serialize(document, options);
    this.#assertDocumentSize(bytes.byteLength);
    return bytes;
  }

  encodeDocumentLeased(document, options = {}) {
    const lease = this.runtime.serializeLeased(document, options);
    try {
      this.#assertDocumentSize(lease.byteLength);
      return lease;
    } catch (error) {
      lease.release();
      throw error;
    }
  }

  encodeInto(document, target, options = {}) {
    const result = this.runtime.serializeIntoBuffer(document, target, options);
    this.#assertDocumentSize(result.bytesWritten);
    return result;
  }

  encodeDocuments(documents, options = {}) {
    if (!Array.isArray(documents)) throw new TypeError('documents must be an array');
    if (documents.length > this.limits.maxWriteBatchSize) {
      throw new BSONLimitError('RawMongo write batch exceeds negotiated server maximum', {
        code: 'RAWMONGO_MAX_WRITE_BATCH_SIZE_EXCEEDED',
        expected: this.limits.maxWriteBatchSize,
        actual: documents.length,
      });
    }
    return documents.map((document) => this.encodeDocument(document, options));
  }

  planWriteBatches(command, documents, options = {}) {
    if (!Array.isArray(documents)) throw new TypeError('documents must be an array');
    const identifier = String(options.identifier || 'documents');
    if (identifier.includes('\0')) {
      throw new TypeError('OP_MSG document sequence identifier cannot contain null bytes');
    }

    const checksumBytes = options.checksumPresent ? 4 : 0;
    const commandBytes = this.runtime.calculateObjectSize(command, options.bsonOptions || {});
    this.#assertDocumentSize(commandBytes);
    const fixedBytes = 21 + commandBytes + 4 + Buffer.byteLength(identifier, 'utf8') + 1 + checksumBytes;
    const batches = [];
    let batch = [];
    let bytes = fixedBytes;

    for (const document of documents) {
      const size = this.runtime.calculateObjectSize(document, options.bsonOptions || {});
      this.#assertDocumentSize(size);
      const wouldOverflow = batch.length > 0 && (
        batch.length >= this.limits.maxWriteBatchSize ||
        bytes + size > this.limits.maxMessageSizeBytes
      );
      if (wouldOverflow) {
        batches.push(Object.freeze(batch));
        batch = [];
        bytes = fixedBytes;
      }
      if (bytes + size > this.limits.maxMessageSizeBytes) {
        throw new BSONLimitError('A single RawMongo write document cannot fit in OP_MSG', {
          code: 'RAWMONGO_DOCUMENT_CANNOT_FIT_MESSAGE',
          expected: this.limits.maxMessageSizeBytes,
          actual: bytes + size,
        });
      }
      batch.push(document);
      bytes += size;
    }
    if (batch.length || documents.length === 0) batches.push(Object.freeze(batch));
    return Object.freeze(batches);
  }

  encodeOpMsgBatches(command, documents, options = {}) {
    return this.planWriteBatches(command, documents, options).map((batch) =>
      this.encodeOpMsg(command, { ...options, documents: batch }),
    );
  }

  encodeOpMsg(command, options = {}) {
    const requestId = options.requestId ?? this.nextRequestId();
    let flags = 0;
    if (options.moreToCome) flags |= FLAG_MORE_TO_COME;
    if (options.exhaustAllowed) flags |= FLAG_EXHAUST_ALLOWED;
    if (options.checksumPresent) flags |= FLAG_CHECKSUM_PRESENT;

    const releases = [];
    const segments = [];
    try {
      const header = Buffer.allocUnsafe(21);
      segments.push(header);

      const leased = options.leased !== false && typeof this.runtime.serializeLeased === 'function';
      const bodyLease = leased
        ? this.encodeDocumentLeased(command, options.bsonOptions)
        : null;
      const body = bodyLease ? asBuffer(bodyLease.bytes) : asBuffer(this.encodeDocument(command, options.bsonOptions));
      if (bodyLease) releases.push(() => bodyLease.release());
      segments.push(body);

      const documents = options.documents || [];
      if (!Array.isArray(documents)) throw new TypeError('documents must be an array');
      if (documents.length > this.limits.maxWriteBatchSize) {
        throw new BSONLimitError('RawMongo write batch exceeds negotiated server maximum', {
          code: 'RAWMONGO_MAX_WRITE_BATCH_SIZE_EXCEEDED',
          expected: this.limits.maxWriteBatchSize,
          actual: documents.length,
        });
      }

      if (documents.length) {
        const identifier = String(options.identifier || 'documents');
        if (identifier.includes('\0')) {
          throw new TypeError('OP_MSG document sequence identifier cannot contain null bytes');
        }
        const identifierBytes = Buffer.from(identifier, 'utf8');
        const encoded = [];
        let documentBytes = 0;
        for (const document of documents) {
          if (leased) {
            const lease = this.encodeDocumentLeased(document, options.bsonOptions);
            releases.push(() => lease.release());
            encoded.push(asBuffer(lease.bytes));
            documentBytes += lease.byteLength;
          } else {
            const bytes = asBuffer(this.encodeDocument(document, options.bsonOptions));
            encoded.push(bytes);
            documentBytes += bytes.byteLength;
          }
        }

        const sectionSize = 4 + identifierBytes.byteLength + 1 + documentBytes;
        const prefix = Buffer.allocUnsafe(1 + 4 + identifierBytes.byteLength + 1);
        let offset = 0;
        prefix[offset++] = 1;
        prefix.writeInt32LE(sectionSize, offset); offset += 4;
        identifierBytes.copy(prefix, offset); offset += identifierBytes.byteLength;
        prefix[offset] = 0;
        segments.push(prefix, ...encoded);
      }

      const checksumBytes = (flags & FLAG_CHECKSUM_PRESENT) ? 4 : 0;
      const messageLength = segments.reduce((sum, segment) => sum + segment.byteLength, 0) + checksumBytes;
      if (messageLength > this.limits.maxMessageSizeBytes) {
        throw new BSONLimitError('RawMongo OP_MSG exceeds negotiated server maximum', {
          code: 'RAWMONGO_MAX_MESSAGE_SIZE_EXCEEDED',
          expected: this.limits.maxMessageSizeBytes,
          actual: messageLength,
        });
      }
      if (messageLength > 0x7fffffff) {
        throw new BSONLimitError('RawMongo OP_MSG exceeds signed 32-bit wire length', {
          code: 'RAWMONGO_MAX_WIRE_LENGTH_EXCEEDED',
          expected: 0x7fffffff,
          actual: messageLength,
        });
      }

      header.writeInt32LE(messageLength, 0);
      header.writeInt32LE(requestId, 4);
      header.writeInt32LE(options.responseTo || 0, 8);
      header.writeInt32LE(OP_MSG, 12);
      header.writeUInt32LE(flags, 16);
      header[20] = 0;

      if (checksumBytes) {
        const checksum = Buffer.allocUnsafe(4);
        checksum.writeUInt32LE(crc32c(segments), 0);
        segments.push(checksum);
      }

      return new WireMessage({ requestId, flags, segments, releases });
    } catch (error) {
      for (const release of releases.splice(0)) {
        try { release(); } catch {}
      }
      throw error;
    }
  }

  decodeDocument(bytes, options = {}) {
    return this.runtime.deserialize(bytes, options);
  }

  viewDocument(bytes, options = {}) {
    return this.runtime.view(bytes, options);
  }

  decodeOpMsg(input, options = {}) {
    const buffer = asBuffer(input);
    if (buffer.byteLength < 21) {
      throw new BSONMalformedDocumentError('MongoDB OP_MSG is too short', 0);
    }

    const messageLength = buffer.readInt32LE(0);
    if (messageLength < 21) {
      throw new BSONMalformedDocumentError('MongoDB OP_MSG has an invalid message length', 0, {
        expected: 21,
        actual: messageLength,
      });
    }
    if (messageLength !== buffer.byteLength) {
      throw new BSONMalformedDocumentError('MongoDB OP_MSG length does not match input', 0, {
        expected: messageLength,
        actual: buffer.byteLength,
      });
    }
    if (messageLength > this.limits.maxMessageSizeBytes) {
      throw new BSONLimitError('RawMongo OP_MSG exceeds negotiated server maximum', {
        code: 'RAWMONGO_MAX_MESSAGE_SIZE_EXCEEDED',
        expected: this.limits.maxMessageSizeBytes,
        actual: messageLength,
      });
    }
    if (buffer.readInt32LE(12) !== OP_MSG) {
      throw new BSONMalformedDocumentError('MongoDB message is not OP_MSG', 12);
    }

    const flags = buffer.readUInt32LE(16);
    const hasChecksum = (flags & FLAG_CHECKSUM_PRESENT) !== 0;
    const payloadEnd = messageLength - (hasChecksum ? 4 : 0);
    let checksum = null;
    if (hasChecksum) {
      checksum = buffer.readUInt32LE(payloadEnd);
      if (options.verifyChecksum !== false) {
        const actual = crc32c(buffer.subarray(0, payloadEnd));
        if (actual !== checksum) {
          throw new BSONMalformedDocumentError('MongoDB OP_MSG CRC-32C checksum mismatch', payloadEnd, {
            code: 'RAWMONGO_CHECKSUM_MISMATCH',
            expected: checksum,
            actual,
          });
        }
      }
    }

    let offset = 20;
    const sections = [];
    while (offset < payloadEnd) {
      const kindOffset = offset;
      const kind = buffer[offset++];
      if (kind === 0) {
        if (offset + 4 > payloadEnd) {
          throw new BSONMalformedDocumentError('Truncated OP_MSG body section', offset);
        }
        const size = buffer.readInt32LE(offset);
        if (size < 5 || offset + size > payloadEnd) {
          throw new BSONMalformedDocumentError('Invalid OP_MSG body BSON size', offset, {
            expected: payloadEnd - offset,
            actual: size,
          });
        }
        const bytes = buffer.subarray(offset, offset + size);
        sections.push(Object.freeze({
          kind,
          bytes: options.includeBytes ? bytes : undefined,
          document: options.views
            ? this.viewDocument(bytes, options.bsonOptions)
            : this.decodeDocument(bytes, options.bsonOptions),
        }));
        offset += size;
        continue;
      }

      if (kind === 1) {
        const sectionStart = offset;
        if (offset + 4 > payloadEnd) {
          throw new BSONMalformedDocumentError('Truncated OP_MSG document sequence', offset);
        }
        const sectionSize = buffer.readInt32LE(offset);
        if (sectionSize < 5 || sectionStart + sectionSize > payloadEnd) {
          throw new BSONMalformedDocumentError('Invalid OP_MSG document sequence size', offset, {
            expected: payloadEnd - sectionStart,
            actual: sectionSize,
          });
        }
        const sectionEnd = sectionStart + sectionSize;
        offset += 4;
        const identifierEnd = buffer.indexOf(0, offset);
        if (identifierEnd < 0 || identifierEnd >= sectionEnd) {
          throw new BSONMalformedDocumentError('Invalid OP_MSG sequence identifier', offset);
        }
        const identifier = buffer.toString('utf8', offset, identifierEnd);
        offset = identifierEnd + 1;
        const documents = [];
        while (offset < sectionEnd) {
          if (offset + 4 > sectionEnd) {
            throw new BSONMalformedDocumentError('Truncated BSON document in OP_MSG sequence', offset);
          }
          const size = buffer.readInt32LE(offset);
          if (size < 5 || offset + size > sectionEnd) {
            throw new BSONMalformedDocumentError('Invalid BSON size in OP_MSG sequence', offset, {
              expected: sectionEnd - offset,
              actual: size,
            });
          }
          const bytes = buffer.subarray(offset, offset + size);
          documents.push(options.views
            ? this.viewDocument(bytes, options.bsonOptions)
            : this.decodeDocument(bytes, options.bsonOptions));
          offset += size;
        }
        sections.push(Object.freeze({ kind, identifier, documents: Object.freeze(documents) }));
        continue;
      }

      throw new BSONMalformedDocumentError(`Unknown OP_MSG section kind ${kind}`, kindOffset);
    }

    if (offset !== payloadEnd) {
      throw new BSONMalformedDocumentError('OP_MSG parsing did not end at the payload boundary', offset, {
        expected: payloadEnd,
        actual: offset,
      });
    }

    return Object.freeze({
      messageLength,
      requestId: buffer.readInt32LE(4),
      responseTo: buffer.readInt32LE(8),
      flags,
      checksum,
      sections: Object.freeze(sections),
    });
  }

  async close() {
    if (this.ownsRuntime) await this.runtime.close();
  }
}

module.exports = {
  RawMongoBsonCodec,
  WireMessage,
  OP_MSG,
  FLAG_CHECKSUM_PRESENT,
  FLAG_MORE_TO_COME,
  FLAG_EXHAUST_ALLOWED,
};
