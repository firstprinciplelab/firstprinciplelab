'use strict';

const { BSONDepthError, BSONLimitError, BSONWorkBudgetError } = require('../errors');

class BsonBudget {
  constructor(limits = {}, profile = 'compat') {
    this.enabled = limits.enabled === true;
    this.profile = profile;
    this.limits = limits;
    this.keys = 0;
    this.arrayItems = 0;
    this.workUnits = 0;
  }

  depth(value, path) {
    if (!this.enabled) return;
    if (value > this.limits.maxDepth) {
      throw new BSONDepthError(value, this.limits.maxDepth, { path, profile: this.profile });
    }
  }

  documentBytes(value, offset) {
    if (!this.enabled) return;
    if (value > this.limits.maxDocumentBytes) {
      throw new BSONLimitError(`BSON document size ${value} exceeds ${this.limits.maxDocumentBytes}`, {
        code: 'BSON_MAX_DOCUMENT_BYTES_EXCEEDED', expected: this.limits.maxDocumentBytes,
        actual: value, offset, profile: this.profile,
      });
    }
  }

  stringBytes(value, path) {
    if (!this.enabled) return;
    if (value > this.limits.maxStringBytes) {
      throw new BSONLimitError(`BSON string size ${value} exceeds ${this.limits.maxStringBytes}`, {
        code: 'BSON_MAX_STRING_BYTES_EXCEEDED', expected: this.limits.maxStringBytes,
        actual: value, path, profile: this.profile,
      });
    }
  }

  binaryBytes(value, path) {
    if (!this.enabled) return;
    if (value > this.limits.maxBinaryBytes) {
      throw new BSONLimitError(`BSON binary size ${value} exceeds ${this.limits.maxBinaryBytes}`, {
        code: 'BSON_MAX_BINARY_BYTES_EXCEEDED', expected: this.limits.maxBinaryBytes,
        actual: value, path, profile: this.profile,
      });
    }
  }

  key(path) {
    if (!this.enabled) return;
    this.keys++;
    if (this.keys > this.limits.maxKeys) {
      throw new BSONLimitError(`BSON key count ${this.keys} exceeds ${this.limits.maxKeys}`, {
        code: 'BSON_MAX_KEYS_EXCEEDED', expected: this.limits.maxKeys,
        actual: this.keys, path, profile: this.profile,
      });
    }
  }

  arrayItem(path) {
    if (!this.enabled) return;
    this.arrayItems++;
    if (this.arrayItems > this.limits.maxArrayItems) {
      throw new BSONLimitError(`BSON array item count ${this.arrayItems} exceeds ${this.limits.maxArrayItems}`, {
        code: 'BSON_MAX_ARRAY_ITEMS_EXCEEDED', expected: this.limits.maxArrayItems,
        actual: this.arrayItems, path, profile: this.profile,
      });
    }
  }

  work(amount = 1, path) {
    if (!this.enabled) return;
    this.workUnits += amount;
    if (this.workUnits > this.limits.maxWorkUnits) {
      throw new BSONWorkBudgetError(this.workUnits, this.limits.maxWorkUnits, {
        path, profile: this.profile,
      });
    }
  }
}

module.exports = { BsonBudget };
