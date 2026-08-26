"use strict";

// src/submodules/log/writer.js
// Zero-dep, write-combining JSON logger with a ring buffer.

class LogWriter {
  constructor({
    flushInterval = 50,         // ms
    batchBytes    = 64 * 1024,  // combine up to ~64KB per flush
    ringSize      = 4096,       // number of lines buffered
    stream        = process.stdout
  } = {}) {
    this.stream = stream;
    this.batchBytes = batchBytes;
    this.ring = new Array(ringSize);
    this.size = ringSize;
    this.head = 0; // next write
    this.tail = 0; // next read
    this.len  = 0;
    this.flushing = false;
    this.dropped = 0;
    this._timer = setInterval(() => this.flush(), flushInterval);
    this._timer.unref?.();
  }

  stop() {
    if (this._timer) clearInterval(this._timer);
    this._timer = null;
    this.flush();
  }

  log(obj) {
    // Stringify once; keep in ring
    let line = null;
    try { line = JSON.stringify(obj) + "\n"; } catch { return false; }
    if (this.len === this.size) {
      // Drop newest (bounded memory); count a drop and bail
      this.dropped++;
      return false;
    }
    this.ring[this.head] = line;
    this.head = (this.head + 1) % this.size;
    this.len++;
    // Opportunistic flush when buffer is ~70% full
    if (this.len * 10 >= this.size * 7) this.flush();
    return true;
  }

  flush() {
    if (this.flushing || this.len === 0) return;
    this.flushing = true;

    let bytes = 0;
    const chunks = [];
    while (this.len > 0 && bytes < this.batchBytes) {
      const line = this.ring[this.tail];
      this.ring[this.tail] = undefined;
      this.tail = (this.tail + 1) % this.size;
      this.len--;
      chunks.push(line);
      bytes += Buffer.byteLength(line);
    }
    const payload = chunks.join("");

    if (!this.stream.write(payload)) {
      this.stream.once("drain", () => { this.flushing = false; this.flush(); });
    } else {
      this.flushing = false;
      if (this.len) this.flush();
    }
  }

  stats() {
    return { dropped: this.dropped, queued: this.len };
  }
}

function createLogWriter(opts) {
  return new LogWriter(opts);
}

export default { LogWriter, createLogWriter };

export { LogWriter, createLogWriter };
