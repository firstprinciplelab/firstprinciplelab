
const {BSON_VERSION_SYMBOL, BSON_MAJOR_VERSION} = require('./constants');

/** @public */
class BSONValue {
  constructor() {
    if (new.target === BSONValue) {
      throw new Error("Cannot instantiate abstract class BSONValue");
    }
  }

  // Abstract getter for _bsontype; must be implemented in subclasses.
  get _bsontype() {
    throw new Error("Abstract getter _bsontype must be implemented in subclass");
  }

  // Returns the BSON major version.
  get [BSON_VERSION_SYMBOL]() {
    return BSON_MAJOR_VERSION;
  }

  // Custom inspect method for Node.js util.inspect.
  [Symbol.for('nodejs.util.inspect.custom')](depth, options, inspect) {
    return this.inspect(depth, options, inspect);
  }

  /**
   * @public
   * Prints a human-readable string of BSON value information.
   * If invoked manually without node.js.inspect function, this will default to a modified JSON.stringify.
   * Must be implemented in subclasses.
   */
  inspect(depth, options, inspect) {
    throw new Error("Abstract method inspect must be implemented in subclass");
  }

  // Converts the value to Extended JSON format.
  toExtendedJSON() {
    throw new Error("Abstract method toExtendedJSON must be implemented in subclass");
  }
}

module.exports = {BSONValue};
