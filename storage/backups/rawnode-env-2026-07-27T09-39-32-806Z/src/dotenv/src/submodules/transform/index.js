
"use strict";

import { Transform } from "stream";
import { parseLine, makeKeyRegex } from "../parser/index.js";
import { CODES, err } from "../errors/index.js";

function byteLength(value) {
  return Buffer.byteLength(String(value ?? ""), "utf8");
}

class RawNodeDotenvTransform extends Transform {
  constructor(opts) {
    super({ objectMode: true, autoDestroy: true });
    const o = opts || {};
    this.lineBuffer = "";
    this.state = { here: null, seenBOM: false, keyRegex: makeKeyRegex(o.keyPattern) };
    this._yieldEvery = typeof o.yieldEvery === "number" ? Math.max(1, o.yieldEvery) : 2000;
    this._lineCount = 0;
    this._maxLineBytes = Number.isFinite(Number(o.maxLineBytes)) ? Math.max(256, Number(o.maxLineBytes)) : 1024 * 1024;
    this._maxHeredocBytes = Number.isFinite(Number(o.maxHeredocBytes)) ? Math.max(1024, Number(o.maxHeredocBytes)) : 8 * 1024 * 1024;
    this._heredocBytes = 0;
  }

  _parseAndPush(raw) {
    if (byteLength(raw) > this._maxLineBytes && this.state.here === null) {
      throw err(CODES.PARSE_ERROR, `Line exceeds maxLineBytes (${this._maxLineBytes})`);
    }

    if (this.state.here !== null) {
      this._heredocBytes += byteLength(raw) + 1;
      if (this._heredocBytes > this._maxHeredocBytes) {
        throw err(CODES.PARSE_ERROR, `Here-doc exceeds maxHeredocBytes (${this._maxHeredocBytes})`);
      }
    }

    const out = parseLine(raw, this.state);
    if (this.state.here === null) this._heredocBytes = 0;
    if (out && out.pending !== true) this.push(out);
  }

  _transform(chunk, enc, cb) {
    let lines;
    try {
      const s = Buffer.isBuffer(chunk) ? chunk.toString("utf8") : String(chunk);
      lines = s.split(/\r\n|\n/);
      lines[0] = this.lineBuffer + lines[0];
      this.lineBuffer = lines.pop() ?? "";
    } catch (e) {
      const wrapped = err(CODES.PARSE_ERROR, e.message);
      this.emit("error", wrapped);
      cb(wrapped);
      return;
    }

    let index = 0;
    const drain = () => {
      try {
        const limit = Math.min(lines.length, index + this._yieldEvery);
        for (; index < limit; index++) {
          this._parseAndPush(lines[index]);
          this._lineCount++;
        }

        if (index < lines.length) {
          setImmediate(drain);
          return;
        }

        cb();
      } catch (e) {
        const wrapped = e && e.code ? e : err(CODES.PARSE_ERROR, e.message);
        this.emit("error", wrapped);
        cb(wrapped);
      }
    };

    drain();
  }

  _flush(cb) {
    try {
      if (this.lineBuffer && this.state.here === null) {
        this._parseAndPush(this.lineBuffer);
      }
      if (this.state.here) {
        return cb(err(CODES.PARSE_ERROR, `Unterminated here-doc for ${this.state.here.key}`));
      }
      cb();
    } catch (e) {
      cb(e);
    }
  }
}

export default RawNodeDotenvTransform;
