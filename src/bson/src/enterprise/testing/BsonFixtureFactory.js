'use strict';

const { ObjectId } = require('../../object-id.js');
const { Int32 } = require('../../int-32.js');
const { Double } = require('../../double.js');
const { Long } = require('../../long.js');
const { Binary } = require('../../binary.js');

class BsonFixtureFactory {
  constructor(seed = 0x6d2b79f5) {
    this.state = Number(seed) >>> 0;
  }

  random() {
    let value = this.state || 0x6d2b79f5;
    value ^= value << 13;
    value ^= value >>> 17;
    value ^= value << 5;
    this.state = value >>> 0;
    return this.state / 0x1_0000_0000;
  }

  integer(min = -1_000_000, max = 1_000_000) {
    return Math.floor(this.random() * (max - min + 1)) + min;
  }

  string(maxLength = 32) {
    const alphabet = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 _-éλ';
    const length = this.integer(0, maxLength);
    let output = '';
    for (let index = 0; index < length; index++) {
      output += alphabet[this.integer(0, alphabet.length - 1)];
    }
    return output;
  }

  objectId() {
    const bytes = Buffer.allocUnsafe(12);
    for (let index = 0; index < bytes.length; index++) bytes[index] = this.integer(0, 255);
    return new ObjectId(bytes);
  }

  scalar() {
    switch (this.integer(0, 12)) {
      case 0: return null;
      case 1: return this.integer();
      case 2: return this.random() * 2_000_000 - 1_000_000;
      case 3: return this.string();
      case 4: return this.random() >= 0.5;
      case 5: return undefined;
      case 6: return new Date(this.integer(0, 2_000_000_000) * 1_000);
      case 7: return BigInt(this.integer());
      case 8: return new Int32(this.integer(-2_000_000_000, 2_000_000_000));
      case 9: return new Double(this.random() * 1_000);
      case 10: return Long.fromNumber(this.integer());
      case 11: return this.objectId();
      default: return new Binary(Buffer.from(this.string(16)));
    }
  }

  document(options = {}, depth = 0) {
    const maxDepth = Number.isSafeInteger(options.maxDepth) ? options.maxDepth : 4;
    const maxKeys = Number.isSafeInteger(options.maxKeys) ? options.maxKeys : 8;
    const output = {};
    const count = this.integer(1, Math.max(1, maxKeys));
    for (let index = 0; index < count; index++) {
      const key = `field_${index}_${this.integer(0, 99)}`;
      if (depth < maxDepth && this.random() < 0.35) {
        output[key] = this.random() < 0.25
          ? this.array(options, depth + 1)
          : this.document(options, depth + 1);
      } else output[key] = this.scalar();
    }
    return output;
  }

  array(options = {}, depth = 0) {
    const maxDepth = Number.isSafeInteger(options.maxDepth) ? options.maxDepth : 4;
    const count = this.integer(0, Number.isSafeInteger(options.maxArrayItems) ? options.maxArrayItems : 8);
    const output = [];
    for (let index = 0; index < count; index++) {
      output.push(depth < maxDepth && this.random() < 0.3
        ? this.document(options, depth + 1)
        : this.scalar());
    }
    return output;
  }
}

module.exports = { BsonFixtureFactory };
