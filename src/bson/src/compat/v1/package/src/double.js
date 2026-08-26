const { BSONValue }  = require( './bson-value');
const { BSONError }  = require( './error');
const { defaultInspect }  = require( './parser/utils');

class Double extends BSONValue {
  get _bsontype() {
    return 'Double';
  }

  /**
   * Create a Double type.
   *
   * @param value - The number we want to represent as a double.
   */
  constructor(value) {
    super();
    // If value is a Number object, extract its primitive value.
    if (value instanceof Number) {
      value = value.valueOf();
    }
    // Coerce value to a number.
    this.value = +value;
  }

  /**
   * Attempt to create a Double type from a string.
   *
   * This method will throw a BSONError if the input string is not representable
   * as an IEEE-754 64-bit double. It rejects non-decimal or non-exponential formats,
   * strings with extraneous characters (other than numeric, '.', '+', '-', 'e', or 'E'),
   * or strings with leading/trailing whitespace.
   *
   * @param value - The string representation of the double.
   */
  static fromString(value) {
    const coercedValue = Number(value);

    if (value === 'NaN') return new Double(NaN);
    if (value === 'Infinity') return new Double(Infinity);
    if (value === '-Infinity') return new Double(-Infinity);

    if (!Number.isFinite(coercedValue)) {
      throw new BSONError(`Input: ${value} is not representable as a Double`);
    }
    if (value.trim() !== value) {
      throw new BSONError(`Input: '${value}' contains whitespace`);
    }
    if (value === '') {
      throw new BSONError('Input is an empty string');
    }
    if (/[^-0-9.+eE]/.test(value)) {
      throw new BSONError(`Input: '${value}' is not in decimal or exponential notation`);
    }
    return new Double(coercedValue);
  }

  /**
   * Access the wrapped double number.
   *
   * @returns The primitive number value.
   */
  valueOf() {
    return this.value;
  }

  toJSON() {
    return this.value;
  }

  toString(radix) {
    return this.value.toString(radix);
  }

  /**
   * Returns an Extended JSON representation.
   *
   * In legacy or relaxed mode (when the value is finite), the raw number is returned.
   * Otherwise, an object with the $numberDouble property is returned.
   */
  toExtendedJSON(options) {
    if (options && (options.legacy || (options.relaxed && isFinite(this.value)))) {
      return this.value;
    }

    // Handle negative zero explicitly.
    if (Object.is(Math.sign(this.value), -0)) {
      return { $numberDouble: '-0.0' };
    }

    return {
      $numberDouble: Number.isInteger(this.value)
        ? this.value.toFixed(1)
        : this.value.toString()
    };
  }

  /**
   * Creates a Double from Extended JSON.
   *
   * If relaxed mode is enabled, returns the primitive number.
   */
  static fromExtendedJSON(doc, options) {
    const doubleValue = parseFloat(doc.$numberDouble);
    return options && options.relaxed ? doubleValue : new Double(doubleValue);
  }

  inspect(depth, options, inspectFn) {
    inspectFn = inspectFn || defaultInspect;
    return `new Double(${inspectFn(this.value, options)})`;
  }
}
module.exports = { Double };
