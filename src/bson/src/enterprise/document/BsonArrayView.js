'use strict';

const { BsonDocumentView } = require('./BsonDocumentView');

class BsonArrayView extends BsonDocumentView {
  get length() { return this.size; }

  elementAt(index) {
    const normalized = Number(index);
    if (!Number.isInteger(normalized)) throw new TypeError('BSON array index must be an integer');
    const resolved = normalized < 0 ? this.length + normalized : normalized;
    if (resolved < 0) return null;
    return this.element(String(resolved));
  }

  at(index, fallback = undefined, options = {}) {
    const element = this.elementAt(index);
    return element ? element.get(options) : fallback;
  }

  toArray(options = {}) {
    this.assertAvailable();
    const output = new Array(this.length);
    for (let index = 0; index < output.length; index++) {
      output[index] = this.at(index, undefined, options);
    }
    return output;
  }

  *keys() {
    this.assertAvailable();
    for (let index = 0; index < this.length; index++) yield index;
  }

  *values(options = {}) {
    this.assertAvailable();
    for (let index = 0; index < this.length; index++) yield this.at(index, undefined, options);
  }

  *entries(options = {}) {
    this.assertAvailable();
    for (let index = 0; index < this.length; index++) yield [index, this.at(index, undefined, options)];
  }

  [Symbol.iterator]() { return this.values(); }
  toJSON() { return this.toArray(); }
}

module.exports = { BsonArrayView };
