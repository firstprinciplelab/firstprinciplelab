const { BSONValue } = require( './bson-value');
const { BSON_INT32_MAX, BSON_INT32_MIN } = require( './constants');
const { BSONError } = require( './error');
const { defaultInspect } = require( './parser/utils');
const { removeLeadingZerosAndExplicitPlus } = require( './utils/string-utils');

class Int32 extends BSONValue {
  get _bsontype() {
    return 'Int32';
  }

  /**
   * Create an Int32 type.
   * @param value - The number or string to represent as an Int32.
   */
  constructor(value) {
    super();
    if (value instanceof Number) {
      value = value.valueOf();
    }
    // Force conversion to a 32-bit integer.
    this.value = (+value) | 0;
  }

  /**
   * Create an Int32 instance from a string representation.
   * Throws an error if the input is not a valid Int32 string.
   * @param value - The string to parse.
   */
  static fromString(value) {
    const cleanedValue = removeLeadingZerosAndExplicitPlus(value);
    const coercedValue = Number(value);

    if (BSON_INT32_MAX < coercedValue) {
      throw new BSONError(`Input: '${value}' is larger than the maximum value for Int32`);
    } else if (BSON_INT32_MIN > coercedValue) {
      throw new BSONError(`Input: '${value}' is smaller than the minimum value for Int32`);
    } else if (!Number.isSafeInteger(coercedValue)) {
      throw new BSONError(`Input: '${value}' is not a safe integer`);
    } else if (coercedValue.toString() !== cleanedValue) {
      throw new BSONError(`Input: '${value}' is not a valid Int32 string`);
    }
    return new Int32(coercedValue);
  }

  /**
   * Returns the wrapped 32-bit integer.
   */
  valueOf() {
    return this.value;
  }

  toString(radix) {
    return this.value.toString(radix);
  }

  toJSON() {
    return this.value;
  }

  /**
   * Returns the Extended JSON representation.
   * In relaxed or legacy mode, returns the raw number.
   */
  toExtendedJSON(options) {
    if (options && (options.relaxed || options.legacy)) return this.value;
    return { $numberInt: this.value.toString() };
  }

  /**
   * Creates an Int32 instance from Extended JSON.
   */
  static fromExtendedJSON(doc, options) {
    return options && options.relaxed ? parseInt(doc.$numberInt, 10) : new Int32(doc.$numberInt);
  }

  inspect(depth, options, inspectFn) {
    inspectFn = inspectFn || defaultInspect;
    return `new Int32(${inspectFn(this.value, options)})`;
  }
}
module.exports = { Int32 };
