'use strict';

import { toOwnedBuffer, zeroize } from '../enc/Encoding.js';

export class SecretBuffer {
  constructor(value, options = {}) {
    this.label = options.label || 'secret';
    this._value = toOwnedBuffer(value, { allowCoercion: options.allowCoercion !== false });
    this.disposed = false;
  }

  get length() {
    return this._value?.length || 0;
  }

  copy() {
    if (this.disposed || !this._value) return undefined;
    return Buffer.from(this._value);
  }

  use(callback) {
    if (this.disposed || !this._value) throw new Error(`${this.label} has been disposed`);
    const copy = Buffer.from(this._value);
    try {
      return callback(copy);
    } finally {
      zeroize(copy);
    }
  }

  replace(value) {
    this.dispose();
    this._value = toOwnedBuffer(value);
    this.disposed = false;
    return this;
  }

  dispose() {
    if (this._value) zeroize(this._value);
    this._value = undefined;
    this.disposed = true;
  }

  [Symbol.dispose]() {
    this.dispose();
  }
}

export default SecretBuffer;
