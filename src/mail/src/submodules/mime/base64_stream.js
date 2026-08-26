'use strict';

const { Transform } = require('stream');

// Base64 encoder that inserts CRLF every 76 characters
class Base64EncodeStream extends Transform {
  constructor(lineLength = 76) {
    super();
    this.lineLength = lineLength;
    this._carry = Buffer.alloc(0);
    this._b64Carry = '';
  }
  _transform(chunk, enc, cb) {
    try {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, enc);
      const data = Buffer.concat([this._carry, buf]);
      // Take groups of 3 bytes to preserve base64 alignment
      const groups = Math.floor(data.length / 3) * 3;
      const leftover = data.slice(groups);
      this._carry = leftover;
      let b64 = data.slice(0, groups).toString('base64');
      if (this._b64Carry.length > 0) {
        b64 = this._b64Carry + b64;
        this._b64Carry = '';
      }
      // push with CRLF breaks
      while (b64.length >= this.lineLength) {
        this.push(b64.slice(0, this.lineLength) + '\r\n');
        b64 = b64.slice(this.lineLength);
      }
      this._b64Carry = b64;
      cb();
    } catch (err) { cb(err); }
  }
  _flush(cb) {
    try {
      let b64 = this._carry.length ? this._carry.toString('base64') : '';
      b64 = this._b64Carry + b64;
      while (b64.length > this.lineLength) {
        this.push(b64.slice(0, this.lineLength) + '\r\n');
        b64 = b64.slice(this.lineLength);
      }
      if (b64.length > 0) this.push(b64 + '\r\n');
      cb();
    } catch (err) { cb(err); }
  }
}

module.exports = { Base64EncodeStream };


