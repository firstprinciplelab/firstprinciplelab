const  { BSONError } = require('./error');
const  { Long } = require('./long');
const  { defaultInspect } = require('./parser/utils');

 class Timestamp extends Long {
  get _bsontype() {
    return 'Timestamp';
  }

  // Maximum value for a Timestamp (as an unsigned 64-bit integer)
  static MAX_VALUE = Long.MAX_UNSIGNED_VALUE;

  // "i" represents the increment, stored in the lower 32 bits (unsigned)
  get i() {
    return this.low >>> 0;
  }

  // "t" represents the time (in seconds since the Unix epoch), stored in the high 32 bits (unsigned)
  get t() {
    return this.high >>> 0;
  }

  /**
   * Constructs a Timestamp.
   * Accepts:
   *   - A bigint (representing a 64-bit integer),
   *   - A Long instance,
   *   - An object with properties { t, i } (both numbers or Int32-like objects).
   */
  constructor(value) {
    if (value == null) {
      // Default to zero if no value provided.
      super(0, 0, true);
    } else if (typeof value === 'bigint') {
      super(value, true);
    } else if (Long.isLong(value)) {
      // If a Long is provided, use its low and high bits.
      super(value.low, value.high, true);
    } else if (typeof value === 'object' && 't' in value && 'i' in value) {
      // Ensure both t and i are numbers (or have _bsontype === 'Int32')
      if (
        typeof value.t !== 'number' &&
        (typeof value.t !== 'object' || value.t._bsontype !== 'Int32')
      ) {
        throw new BSONError('Timestamp constructed from { t, i } must provide t as a number');
      }
      if (
        typeof value.i !== 'number' &&
        (typeof value.i !== 'object' || value.i._bsontype !== 'Int32')
      ) {
        throw new BSONError('Timestamp constructed from { t, i } must provide i as a number');
      }
      const t = Number(value.t);
      const i = Number(value.i);
      if (t < 0 || Number.isNaN(t)) {
        throw new BSONError('Timestamp constructed from { t, i } must provide a positive t');
      }
      if (i < 0 || Number.isNaN(i)) {
        throw new BSONError('Timestamp constructed from { t, i } must provide a positive i');
      }
      if (t > 0xffffffff) {
        throw new BSONError('Timestamp constructed from { t, i } must provide t equal or less than uint32 max');
      }
      if (i > 0xffffffff) {
        throw new BSONError('Timestamp constructed from { t, i } must provide i equal or less than uint32 max');
      }
      // For Timestamp, the lower 32 bits store "i" and the high 32 bits store "t"
      super(i, t, true);
    } else {
      throw new BSONError(
        'A Timestamp can only be constructed with: bigint, Long, or { t: number; i: number }'
      );
    }
  }

  /**
   * Returns a Timestamp represented by the given 32-bit integer value.
   */
  static fromInt(value) {
    return new Timestamp(Long.fromInt(value, true));
  }

  /**
   * Returns a Timestamp representing the given number.
   */
  static fromNumber(value) {
    return new Timestamp(Long.fromNumber(value, true));
  }

  /**
   * Returns a Timestamp from the given high and low 32-bit values.
   * @param {number} lowBits - The lower 32 bits (representing i).
   * @param {number} highBits - The higher 32 bits (representing t).
   */
  static fromBits(lowBits, highBits) {
    return new Timestamp({ t: highBits, i: lowBits });
  }

  /**
   * Returns a Timestamp from the given string, using the specified radix.
   * @param {string} str - The string representation.
   * @param {number} optRadix - The radix (e.g. 10).
   */
  static fromString(str, optRadix) {
    return new Timestamp(Long.fromString(str, true, optRadix));
  }

  toJSON() {
    return { $timestamp: this.toString() };
  }

  /**
   * Returns the Extended JSON representation of the Timestamp.
   */
  toExtendedJSON() {
    return { $timestamp: { t: this.t, i: this.i } };
  }

  /**
   * Constructs a Timestamp from Extended JSON.
   * @param {object} doc - The Extended JSON document.
   */
  static fromExtendedJSON(doc) {
    // If the fields are Long instances, extract the low 32 bits.
    const i = Long.isLong(doc.$timestamp.i)
      ? doc.$timestamp.i.getLowBitsUnsigned()
      : doc.$timestamp.i;
    const t = Long.isLong(doc.$timestamp.t)
      ? doc.$timestamp.t.getLowBitsUnsigned()
      : doc.$timestamp.t;
    return new Timestamp({ t, i });
  }

  inspect(depth, options, inspectFn) {
    inspectFn = inspectFn || defaultInspect;
    const tStr = inspectFn(this.t, options);
    const iStr = inspectFn(this.i, options);
    return `new Timestamp({ t: ${tStr}, i: ${iStr} })`;
  }
}

module.exports = { Timestamp };
