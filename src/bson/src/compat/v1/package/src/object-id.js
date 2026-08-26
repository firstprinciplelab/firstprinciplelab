const { BSONValue } = require('./bson-value')
const { BSONError } = require('./error')
const { defaultInspect } = require('./parser/utils')
const { ByteUtils } = require('./utils/byte-utils')
const { NumberUtils } = require('./utils/number-utils')

// Unique sequence for the current process (initialized on first use)
let PROCESS_UNIQUE = null;

/** ObjectId hexString cache */
const __idCache = new WeakMap();

class ObjectId extends BSONValue {
  static index = Math.floor(Math.random() * 0xffffff);
  static cacheHexString;

  /**
   * Creates a new ObjectId.
   *
   * @param {string|number|ObjectId|object|Uint8Array} inputId - The input used to create a new ObjectId.
   */
  constructor(inputId) {
    super();
    let workingId;
    if (typeof inputId === 'object' && inputId && 'id' in inputId) {
      if (typeof inputId.id !== 'string' && !ArrayBuffer.isView(inputId.id)) {
        throw new BSONError('Argument passed in must have an id that is of type string or Buffer');
      }
      if ('toHexString' in inputId && typeof inputId.toHexString === 'function') {
        workingId = ByteUtils.fromHex(inputId.toHexString());
      } else {
        workingId = inputId.id;
      }
    } else {
      workingId = inputId;
    }

    if (workingId == null || typeof workingId === 'number') {
      // Most common use case (blank id, new ObjectId instance)
      // Generate a new id
      this.buffer = ObjectId.generate(typeof workingId === 'number' ? workingId : undefined);
    } else if (ArrayBuffer.isView(workingId) && workingId.byteLength === 12) {
      // If the workingId is a 12 byte buffer
      this.buffer = ByteUtils.toLocalBufferType(workingId);
    } else if (typeof workingId === 'string') {
      if (ObjectId.validateHexString(workingId)) {
        this.buffer = ByteUtils.fromHex(workingId);
        if (ObjectId.cacheHexString) {
          __idCache.set(this, workingId);
        }
      } else {
        throw new BSONError(
          'input must be a 24 character hex string, 12 byte Uint8Array, or an integer'
        );
      }
    } else {
      throw new BSONError('Argument passed in does not match the accepted types');
    }
  }

  get _bsontype() {
    return 'ObjectId';
  }

  get id() {
    return this.buffer;
  }

  set id(value) {
    this.buffer = value;
    if (ObjectId.cacheHexString) {
      __idCache.set(this, ByteUtils.toHex(value));
    }
  }

  static validateHexString(string) {
    if (!string || string.length !== 24) return false;
    for (let i = 0; i < 24; i++) {
      const char = string.charCodeAt(i);
      if (
        (char >= 48 && char <= 57) ||  // 0-9
        (char >= 97 && char <= 102) || // a-f
        (char >= 65 && char <= 70)     // A-F
      ) {
        continue;
      }
      return false;
    }
    return true;
  }

  toHexString() {
    if (ObjectId.cacheHexString) {
      const cached = __idCache.get(this);
      if (cached) return cached;
    }
    const hexString = ByteUtils.toHex(this.id);
    if (ObjectId.cacheHexString) {
      __idCache.set(this, hexString);
    }
    return hexString;
  }

  static getInc() {
    return (ObjectId.index = (ObjectId.index + 1) % 0xffffff);
  }

  static generate(time) {
    if (typeof time !== 'number') {
      time = Math.floor(Date.now() / 1000);
    }
    const inc = ObjectId.getInc();
    const buffer = ByteUtils.allocateUnsafe(12);

    // 4-byte timestamp
    NumberUtils.setInt32BE(buffer, 0, time);

    // set PROCESS_UNIQUE if not initialized
    if (PROCESS_UNIQUE === null) {
      PROCESS_UNIQUE = ByteUtils.randomBytes(5);
    }

    // 5-byte process unique
    buffer[4] = PROCESS_UNIQUE[0];
    buffer[5] = PROCESS_UNIQUE[1];
    buffer[6] = PROCESS_UNIQUE[2];
    buffer[7] = PROCESS_UNIQUE[3];
    buffer[8] = PROCESS_UNIQUE[4];

    // 3-byte counter
    buffer[11] = inc & 0xff;
    buffer[10] = (inc >> 8) & 0xff;
    buffer[9] = (inc >> 16) & 0xff;

    return buffer;
  }

  toString(encoding) {
    if (encoding === 'base64') return ByteUtils.toBase64(this.id);
    if (encoding === 'hex') return this.toHexString();
    return this.toHexString();
  }

  toJSON() {
    return this.toHexString();
  }

  static is(variable) {
    return (
      variable != null &&
      typeof variable === 'object' &&
      '_bsontype' in variable &&
      variable._bsontype === 'ObjectId'
    );
  }

  equals(otherId) {
    if (otherId === undefined || otherId === null) {
      return false;
    }

    if (ObjectId.is(otherId)) {
      return (
        this.buffer[11] === otherId.buffer[11] && ByteUtils.equals(this.buffer, otherId.buffer)
      );
    }

    if (typeof otherId === 'string') {
      return otherId.toLowerCase() === this.toHexString();
    }

    if (typeof otherId === 'object' && typeof otherId.toHexString === 'function') {
      const otherIdString = otherId.toHexString();
      const thisIdString = this.toHexString();
      return typeof otherIdString === 'string' && otherIdString.toLowerCase() === thisIdString;
    }

    return false;
  }

  getTimestamp() {
    const timestamp = new Date();
    const time = NumberUtils.getUint32BE(this.buffer, 0);
    timestamp.setTime(Math.floor(time) * 1000);
    return timestamp;
  }

  static createPk() {
    return new ObjectId();
  }

  serializeInto(uint8array, index) {
    uint8array[index] = this.buffer[0];
    uint8array[index + 1] = this.buffer[1];
    uint8array[index + 2] = this.buffer[2];
    uint8array[index + 3] = this.buffer[3];
    uint8array[index + 4] = this.buffer[4];
    uint8array[index + 5] = this.buffer[5];
    uint8array[index + 6] = this.buffer[6];
    uint8array[index + 7] = this.buffer[7];
    uint8array[index + 8] = this.buffer[8];
    uint8array[index + 9] = this.buffer[9];
    uint8array[index + 10] = this.buffer[10];
    uint8array[index + 11] = this.buffer[11];
    return 12;
  }

  static createFromTime(time) {
    const buffer = ByteUtils.allocate(12);
    for (let i = 11; i >= 4; i--) {
      buffer[i] = 0;
    }
    NumberUtils.setInt32BE(buffer, 0, time);
    return new ObjectId(buffer);
  }

  static createFromHexString(hexString) {
    if (!hexString || hexString.length !== 24) {
      throw new BSONError('hex string must be 24 characters');
    }
    return new ObjectId(ByteUtils.fromHex(hexString));
  }

  static createFromBase64(base64) {
    if (!base64 || base64.length !== 16) {
      throw new BSONError('base64 string must be 16 characters');
    }
    return new ObjectId(ByteUtils.fromBase64(base64));
  }

  static isValid(id) {
    if (id == null) return false;
    if (typeof id === 'string') return ObjectId.validateHexString(id);
    try {
      new ObjectId(id);
      return true;
    } catch (e) {
      return false;
    }
  }

  toExtendedJSON() {
    return { $oid: this.toHexString() };
  }

  static fromExtendedJSON(doc) {
    return new ObjectId(doc.$oid);
  }

  isCached() {
    return ObjectId.cacheHexString && __idCache.has(this);
  }

  inspect(depth, options, inspectFn) {
    inspectFn = inspectFn || defaultInspect;
    return `new ObjectId(${inspectFn(this.toHexString(), options)})`;
  }
}
module.exports = {ObjectId};
