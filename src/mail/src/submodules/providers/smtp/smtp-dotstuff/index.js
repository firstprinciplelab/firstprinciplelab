"use strict";

const { Transform } = require("stream");

/**
 * DATA path dot-stuffing & CRLF normalizer with 998-char soft line limit.
 * - Prefix leading '.' with another '.'
 * - Normalize LF/CRLF to CRLF
 * - Soft-wrap lines longer than 998 bytes
 */
class DotStuffTransform extends Transform {
  constructor() {
    super();
    this._carry = "";
    this._lineLen = 0;
    this._isLineStart = true;
  }

  _transform(chunk, enc, cb) {
    try {
      const s = Buffer.isBuffer(chunk) ? chunk.toString("utf8") : String(chunk);
      let data = this._carry + s;
      this._carry = "";

      // Normalize newlines to CRLF and process per char
      for (let i = 0; i < data.length; i++) {
        let ch = data[i];
        if (ch === "\r") {
          // will be handled when \n arrives; skip
          continue;
        }
        if (ch === "\n") {
          this.push(Buffer.from("\r\n", "utf8"));
          this._lineLen = 0;
          this._isLineStart = true;
          continue;
        }

        // Start of line with '.' → dot-stuff
        if (this._isLineStart === true && ch === ".") {
          this.push(Buffer.from("..", "utf8"));
          this._lineLen += 2;
          this._isLineStart = false;
          continue;
        }

        // Soft wrap at 998 bytes (SMTP line length recommendation)
        if (this._lineLen >= 998) {
          this.push(Buffer.from("\r\n", "utf8"));
          this._lineLen = 0;
          this._isLineStart = true;
          // re-check start-of-line dot-stuff for current char
          if (ch === ".") {
            this.push(Buffer.from("..", "utf8"));
            this._lineLen += 2;
            this._isLineStart = false;
            continue;
          }
        }

        // Normal character
        this.push(Buffer.from(ch, "utf8"));
        this._lineLen += Buffer.byteLength(ch, "utf8");
        this._isLineStart = false;
      }

      cb();
    } catch (e) {
      cb(e);
    }
  }

  _flush(cb) {
    try {
      // nothing special; terminator handled by caller
      cb();
    } catch (e) {
      cb(e);
    }
  }
}

module.exports = { DotStuffTransform };


