const { BSONValue }  = require('./bson-value');
const  { defaultInspect }  = require('./parser/utils');

class BSONSymbol extends BSONValue {
  get _bsontype() {
    return 'BSONSymbol';
  }

  /**
   * @param {string} value - the string representing the symbol.
   */
  constructor(value) {
    super();
    this.value = value;
  }

  /** Access the wrapped string value. */
  valueOf() {
    return this.value;
  }

  toString() {
    return this.value;
  }

  toJSON() {
    return this.value;
  }

  toExtendedJSON() {
    return { $symbol: this.value };
  }

  static fromExtendedJSON(doc) {
    return new BSONSymbol(doc.$symbol);
  }

  inspect(depth, options, inspect) {
    inspect = inspect || defaultInspect;
    return `new BSONSymbol(${inspect(this.value, options)})`;
  }
}

module.exports = {BSONSymbol};
