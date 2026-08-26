'use strict';

const { ByteUtils } = require('../../utils/byte-utils');
const { NumberUtils } = require('../../utils/number-utils');
const { parseToElements } = require('../../parser/on-demand/parse-to-elements');
const { BsonElementView } = require('./BsonElementView');
const { BSONOwnershipError } = require('../errors');

class BsonDocumentView {
  constructor(runtime, input, options = {}) {
    this.runtime = runtime;
    this.options = { ...options };
    this.bytes = ByteUtils.toLocalBufferType(input);
    this.owned = options.owned === true;
    if (this.owned) this.bytes = ByteUtils.toLocalBufferType(this.bytes.slice());
    this.released = false;
    this._elements = null;
    this._index = null;
    this._materialized = undefined;
    runtime.metrics.increment('lazyViews');
  }

  assertAvailable() {
    if (this.released || !this.bytes) {
      throw new BSONOwnershipError('BSON document view has been released', { code: 'BSON_VIEW_RELEASED' });
    }
  }

  get byteLength() { this.assertAvailable(); return this.bytes.byteLength; }
  get size() { return this.elements().length; }

  elements() {
    this.assertAvailable();
    if (!this._elements) this._elements = parseToElements(this.bytes, 0, {
      maxElements: this.options.maxElements,
    });
    return this._elements;
  }

  index() {
    if (this._index) return this._index;
    const index = new Map();
    for (const descriptor of this.elements()) {
      const name = ByteUtils.toUTF8(
        this.bytes,
        descriptor[1],
        descriptor[1] + descriptor[2],
        false
      );
      index.set(name, descriptor);
    }
    this._index = index;
    return index;
  }

  has(name) { return this.index().has(String(name)); }

  keys() { this.assertAvailable(); return this.index().keys(); }

  *values() {
    this.assertAvailable();
    for (const [name, descriptor] of this.index()) yield new BsonElementView(this, descriptor, name);
  }

  *entries() {
    this.assertAvailable();
    for (const [name, descriptor] of this.index()) yield [name, new BsonElementView(this, descriptor, name)];
  }

  element(name) {
    const key = String(name);
    const descriptor = this.index().get(key);
    return descriptor ? new BsonElementView(this, descriptor, key) : null;
  }

  get(name, fallback = undefined, options = {}) {
    const element = this.element(name);
    return element ? element.get(options) : fallback;
  }

  getString(name, fallback = undefined) {
    const value = this.get(name, fallback);
    if (value === fallback) return fallback;
    if (typeof value !== 'string') throw new TypeError(`BSON field ${name} is not a string`);
    return value;
  }

  getInt32(name, fallback = undefined) {
    const value = this.get(name, fallback);
    if (value === fallback) return fallback;
    if (!Number.isInteger(value)) throw new TypeError(`BSON field ${name} is not an Int32`);
    return value;
  }

  getObjectId(name, fallback = undefined) {
    const value = this.get(name, fallback);
    if (value === fallback) return fallback;
    if (value?._bsontype !== 'ObjectId') throw new TypeError(`BSON field ${name} is not an ObjectId`);
    return value;
  }

  raw(name) { return this.element(name)?.raw(); }

  getView(name) {
    const element = this.element(name);
    return element ? element.view() : null;
  }

  decodeElement(descriptor) {
    const [type, nameOffset, nameLength, valueOffset, valueLength] = descriptor;
    const documentLength = 4 + 1 + nameLength + 1 + valueLength + 1;
    const buffer = ByteUtils.allocateUnsafe(documentLength);
    NumberUtils.setInt32LE(buffer, 0, documentLength);
    let offset = 4;
    buffer[offset++] = type;
    buffer.set(this.bytes.subarray(nameOffset, nameOffset + nameLength), offset);
    offset += nameLength;
    buffer[offset++] = 0;
    buffer.set(this.bytes.subarray(valueOffset, valueOffset + valueLength), offset);
    offset += valueLength;
    buffer[offset] = 0;
    const object = this.runtime.deserialize(buffer, this.options);
    const name = ByteUtils.toUTF8(this.bytes, nameOffset, nameOffset + nameLength, false);
    return object[name];
  }

  select(names, options = {}) {
    const output = options.nullPrototype === true ? Object.create(null) : {};
    for (const name of names) if (this.has(name)) output[name] = this.get(name, undefined, options);
    return output;
  }

  project(names, options = {}) { return this.select(names, options); }

  toObject(options = {}) {
    this.assertAvailable();
    if (this._materialized === undefined || options.fresh === true) {
      const value = this.runtime.deserialize(this.bytes, { ...this.options, ...options });
      if (options.fresh !== true) this._materialized = value;
      this.runtime.metrics.increment('lazyMaterializations');
      return value;
    }
    return this._materialized;
  }

  retain() {
    this.assertAvailable();
    if (!this.owned) {
      this.bytes = ByteUtils.toLocalBufferType(this.bytes.slice());
      this.owned = true;
    }
    return this;
  }

  toOwnedBuffer() {
    this.assertAvailable();
    return ByteUtils.toLocalBufferType(this.bytes.slice());
  }

  release() {
    if (this.released) return false;
    this.released = true;
    this.bytes = null;
    this._elements = null;
    this._index = null;
    this._materialized = undefined;
    return true;
  }

  [Symbol.iterator]() { return this.entries(); }
  toJSON() { return this.toObject(); }
}

module.exports = { BsonDocumentView };
