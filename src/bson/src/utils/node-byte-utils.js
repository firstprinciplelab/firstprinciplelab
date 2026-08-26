const { BSONError } = require( '../error');
const { parseUtf8 } = require( '../parse-utf8');
const { tryReadBasicLatin, tryWriteBasicLatin } = require( './latin');

// Node.js globals: Buffer and require are assumed to be available in the Node.js environment.

function nodejsMathRandomBytes(byteLength) {
  return nodeJsByteUtils.fromNumberArray(
    Array.from({ length: byteLength }, () => Math.floor(Math.random() * 256))
  );
}

/** Secure random source used by ObjectId and BSON helpers.
 * Node's crypto module is a platform primitive and must not silently degrade to Math.random().
 */
const nodejsRandomBytes = (() => {
  try {
    return require('node:crypto').randomBytes;
  } catch (cause) {
    const crypto = globalThis.crypto;
    if (crypto && typeof crypto.getRandomValues === 'function') {
      return (byteLength) => crypto.getRandomValues(new Uint8Array(byteLength));
    }
    return () => {
      throw new BSONError('A cryptographically secure random source is required', { cause });
    };
  }
})();

const nodeJsByteUtils = {
  toLocalBufferType(potentialBuffer) {
    if (Buffer.isBuffer(potentialBuffer)) {
      return potentialBuffer;
    }
    if (ArrayBuffer.isView(potentialBuffer)) {
      return Buffer.from(
        potentialBuffer.buffer,
        potentialBuffer.byteOffset,
        potentialBuffer.byteLength
      );
    }
    const stringTag =
      potentialBuffer?.[Symbol.toStringTag] ??
      Object.prototype.toString.call(potentialBuffer);
    if (
      stringTag === 'ArrayBuffer' ||
      stringTag === 'SharedArrayBuffer' ||
      stringTag === '[object ArrayBuffer]' ||
      stringTag === '[object SharedArrayBuffer]'
    ) {
      return Buffer.from(potentialBuffer);
    }
    throw new BSONError(`Cannot create Buffer from the passed potentialBuffer.`);
  },

  allocate(size) {
    return Buffer.alloc(size);
  },

  allocateUnsafe(size) {
    return Buffer.allocUnsafe(size);
  },

  equals(a, b) {
    return nodeJsByteUtils.toLocalBufferType(a).equals(b);
  },

  fromNumberArray(array) {
    return Buffer.from(array);
  },

  fromBase64(base64) {
    return Buffer.from(base64, 'base64');
  },

  toBase64(buffer) {
    return nodeJsByteUtils.toLocalBufferType(buffer).toString('base64');
  },

  /** **Legacy** binary strings are an outdated method of data transfer. */
  fromISO88591(codePoints) {
    return Buffer.from(codePoints, 'binary');
  },

  /** **Legacy** binary strings are an outdated method of data transfer. */
  toISO88591(buffer) {
    return nodeJsByteUtils.toLocalBufferType(buffer).toString('binary');
  },

  fromHex(hex) {
    return Buffer.from(hex, 'hex');
  },

  toHex(buffer) {
    return nodeJsByteUtils.toLocalBufferType(buffer).toString('hex');
  },

  toUTF8(buffer, start, end, fatal) {
    const basicLatin = end - start <= 20 ? tryReadBasicLatin(buffer, start, end) : null;
    if (basicLatin != null) {
      return basicLatin;
    }

    const string = nodeJsByteUtils.toLocalBufferType(buffer).toString('utf8', start, end);
    if (fatal) {
      for (let i = 0; i < string.length; i++) {
        if (string.charCodeAt(i) === 0xfffd) {
          // Trigger fatal parsing of the bytes.
          parseUtf8(buffer, start, end, true);
          break;
        }
      }
    }
    return string;
  },

  utf8ByteLength(input) {
    return Buffer.byteLength(input, 'utf8');
  },

  encodeUTF8Into(buffer, source, byteOffset) {
    const latinBytesWritten = tryWriteBasicLatin(buffer, source, byteOffset);
    if (latinBytesWritten != null) {
      return latinBytesWritten;
    }
    return nodeJsByteUtils.toLocalBufferType(buffer).write(source, byteOffset, undefined, 'utf8');
  },

  randomBytes: nodejsRandomBytes,

  swap32(buffer) {
    return nodeJsByteUtils.toLocalBufferType(buffer).swap32();
  }
};



module.exports = {
  nodeJsByteUtils,
  nodejsMathRandomBytes,
  nodejsRandomBytes
}
