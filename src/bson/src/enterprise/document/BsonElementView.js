'use strict';

const { ByteUtils } = require('../../utils/byte-utils');
const { NumberUtils } = require('../../utils/number-utils');
const constants = require('../../constants');
const { ObjectId } = require('../../object-id');
const { Long } = require('../../long');
const { BSONOwnershipError } = require('../errors');

class BsonElementView {
  constructor(document, descriptor, name) {
    this.document = document;
    this.descriptor = descriptor;
    this.name = name;
  }

  get type() { return this.descriptor[0]; }
  get valueOffset() { return this.descriptor[3]; }
  get valueLength() { return this.descriptor[4]; }

  raw() {
    this.document.assertAvailable();
    return this.document.bytes.subarray(this.valueOffset, this.valueOffset + this.valueLength);
  }

  get(options = {}) {
    this.document.assertAvailable();
    const bytes = this.document.bytes;
    const offset = this.valueOffset;
    switch (this.type) {
      case constants.BSON_DATA_STRING: {
        const size = NumberUtils.getInt32LE(bytes, offset);
        return ByteUtils.toUTF8(bytes, offset + 4, offset + 4 + size - 1, options.validateUtf8 !== false);
      }
      case constants.BSON_DATA_INT:
        return NumberUtils.getInt32LE(bytes, offset);
      case constants.BSON_DATA_NUMBER:
        return NumberUtils.getFloat64LE(bytes, offset);
      case constants.BSON_DATA_BOOLEAN:
        return bytes[offset] === 1;
      case constants.BSON_DATA_NULL:
        return null;
      case constants.BSON_DATA_UNDEFINED:
        return undefined;
      case constants.BSON_DATA_DATE: {
        const value = new Long(NumberUtils.getInt32LE(bytes, offset), NumberUtils.getInt32LE(bytes, offset + 4));
        return new Date(value.toNumber());
      }
      case constants.BSON_DATA_OID:
        return new ObjectId(bytes.subarray(offset, offset + 12));
      case constants.BSON_DATA_LONG:
        return options.useBigInt64
          ? NumberUtils.getBigInt64LE(bytes, offset)
          : new Long(NumberUtils.getInt32LE(bytes, offset), NumberUtils.getInt32LE(bytes, offset + 4));
      case constants.BSON_DATA_OBJECT:
        return this.document.runtime.view(bytes.subarray(offset, offset + this.valueLength), {
          owned: false,
          ...this.document.options,
        });
      case constants.BSON_DATA_ARRAY: {
        const { BsonArrayView } = require('./BsonArrayView');
        return new BsonArrayView(
          this.document.runtime,
          bytes.subarray(offset, offset + this.valueLength),
          { owned: false, ...this.document.options },
        );
      }
      default:
        return this.document.decodeElement(this.descriptor);
    }
  }

  view() {
    if (this.type !== constants.BSON_DATA_OBJECT && this.type !== constants.BSON_DATA_ARRAY) {
      throw new TypeError(`BSON element ${this.name} is not a document or array`);
    }
    if (this.type === constants.BSON_DATA_ARRAY) {
      const { BsonArrayView } = require('./BsonArrayView');
      return new BsonArrayView(this.document.runtime, this.raw(), {
        owned: false,
        ...this.document.options,
      });
    }
    return this.document.runtime.view(this.raw(), { owned: false, ...this.document.options });
  }
}

module.exports = { BsonElementView };
