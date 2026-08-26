
'use strict';

class RenderScheduler {
  constructor({ stream, throttleMs = 50 }) {
    this.stream = stream;
    this.throttleMs = throttleMs;
    this._pending = false;
    this._lastTs = 0;
    this._backpressure = false;
    this._drainBound = this._onDrain.bind(this);
    this._dropReasons = { throttle: 0, backpressure: 0 };
  }

  schedule(fn) {
    const now = Date.now();
    if (this._backpressure === true) { this._dropReasons.backpressure += 1; return; }
    if (this._pending === true) { this._dropReasons.throttle += 1; return; }

    const elapsed = now - this._lastTs;
    if (elapsed >= this.throttleMs) {
      this._pending = true;
      queueMicrotask(() => this._run(fn));
      return;
    }
    this._pending = true;
    setTimeout(() => this._run(fn), this.throttleMs - elapsed);
  }

  _run(fn) {
    try {
      fn();
    } finally {
      this._pending = false;
      this._lastTs = Date.now();
    }
  }

  write(str) {
    const ok = this.stream.write(str);
    if (ok === false) {
      this._backpressure = true;
      this.stream.once('drain', this._drainBound);
    }
    return ok;
  }

  _onDrain() {
    this._backpressure = false;
  }

  stats() {
    return {
      throttleDrops: this._dropReasons.throttle,
      backpressureDrops: this._dropReasons.backpressure,
      backpressure: this._backpressure,
    };
  }
}

export default { RenderScheduler };
