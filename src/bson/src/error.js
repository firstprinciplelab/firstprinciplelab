const { BSON_MAJOR_VERSION } = require('./constants');


/**
 * @public
 * @category Error
 *
 * `BSONError` objects are thrown when BSON encounters an error.
 *
 * This is the parent class for all the other errors thrown by this library.
 */
class BSONError extends Error {
  // Underlying flag to identify BSON errors.
  get bsonError() {
    return true;
  }

  get name() {
    return 'BSONError';
  }

  constructor(message, options) {
    super(message, options);
  }

  /**
   * @public
   *
   * All errors thrown from the BSON library inherit from `BSONError`.
   * This method can assist with determining if an error originates from the BSON library
   * even if it does not pass an `instanceof` check against this class' constructor.
   *
   * @param value - any javascript value that needs type checking
   */
  static isBSONError(value) {
    return (
      value != null &&
      typeof value === 'object' &&
      'bsonError' in value &&
      value.bsonError === true &&
      // Check for existence of standard Error properties without accessing them directly.
      'name' in value &&
      'message' in value &&
      'stack' in value
    );
  }
}

/**
 * @public
 * @category Error
 */
class BSONVersionError extends BSONError {
  get name() {
    return 'BSONVersionError';
  }

  constructor() {
    super(`Unsupported BSON version, bson types must be from bson ${BSON_MAJOR_VERSION}.x.x`);
  }
}

/**
 * @public
 * @category Error
 *
 * An error generated when BSON functions encounter an unexpected input
 * or reaches an unexpected/invalid internal state
 *
 */
class BSONRuntimeError extends BSONError {
  get name() {
    return 'BSONRuntimeError';
  }

  constructor(message) {
    super(message);
  }
}

/**
 * @public
 * @category Error
 *
 * @experimental
 *
 * An error generated when BSON bytes are invalid.
 * Reports the offset the parser was able to reach before encountering the error.
 */
class BSONOffsetError extends BSONError {
  get name() {
    return 'BSONOffsetError';
  }

  constructor(message, offset, options) {
    super(`${message}. offset: ${offset}`, options);
    this.offset = offset;
  }
}
module.exports = {
  BSONError,
  BSONVersionError,
  BSONRuntimeError,
  BSONOffsetError
};

// Additive enterprise error surface. The base classes above remain byte-for-byte compatible.
Object.assign(module.exports, require('./enterprise/errors'));
