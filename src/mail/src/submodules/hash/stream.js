"use strict";

const { Writable, PassThrough, pipeline } = require("stream");
const { setTimeout: sleep } = require("timers/promises");
const crypto = require("crypto");
const { LimitError, AbortError, AlgError } = require("./errors");
const { base64url } = require("./token");

class _HashSink extends Writable {
  constructor(hash, cap, signal, done) {
    super();
    this._hash = hash;
    this._cap = cap | 0;
    this._size = 0;
    this._done = done;
    this._onAbort = null;
    if (signal) {
      this._onAbort = () => this.destroy(new AbortError());
      if (signal.aborted === true) this._onAbort();
      else signal.addEventListener("abort", this._onAbort, { once: true });
    }
  }
  _write(chunk, _enc, cb) {
    try {
      this._size += chunk.length | 0;
      if (this._cap && this._size > this._cap) {
        cb(new LimitError("stream cap exceeded"));
        return;
      }
      this._hash.update(chunk);
      cb();
    } catch (e) {
      cb(e);
    }
  }
  _final(cb) {
    try {
      if (typeof this._done === "function") this._done();
      cb();
    } catch (e) {
      cb(e);
    }
  }
  _destroy(err, cb) {
    if (this._onAbort) {
      try { this._onAbort = null; } catch {}
    }
    cb(err);
  }
}

async function streamDigest(algo, readable, { encoding = "base64url", signal, maxBytes } = {}) {
  const a = String(algo || "sha256").toLowerCase();
  let hash;
  try {
    hash = crypto.createHash(a);
  } catch {
    throw new AlgError("Unsupported hash: " + a);
  }
  await new Promise((resolve, reject) => {
    const sink = new _HashSink(hash, maxBytes | 0, signal, resolve);
    pipeline(readable, sink, (err) => err ? reject(err) : resolve());
  });
  const out = hash.digest();
  if (encoding === "hex") return out.toString("hex");
  if (encoding === "base64") return out.toString("base64");
  return base64url(out);
}

async function attachmentsFingerprint(streams, { algo = "sha256", signal, maxBytes } = {}) {
  // streams: Array<Readable | { stream: Readable, filename?: string }>
  const h = crypto.createHash(String(algo));
  const line = async (s, name) => {
    const sum = await streamDigest(algo, s, { encoding: "base64url", signal, maxBytes });
    const rec = `${name || ""}:${sum}\n`;
    h.update(Buffer.from(rec, "utf8"));
  };
  for (let i = 0; i < (streams || []).length; i++) {
    const it = streams[i];
    const rs = it && typeof it.pipe === "function" ? it : (it && it.stream) ? it.stream : null;
    const fn = it && it.filename ? String(it.filename) : "";
    if (!rs) continue;
    // eslint-disable-next-line no-await-in-loop
    await line(rs, fn);
    if ((i & 7) === 7) {
      // cooperative yield
      // eslint-disable-next-line no-await-in-loop
      await sleep(0);
    }
  }
  return base64url(h.digest());
}

module.exports = { streamDigest, attachmentsFingerprint };


