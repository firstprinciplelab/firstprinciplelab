
"use strict";

class Counter {
  constructor() { this.v = 0; }
  inc(n = 1) { this.v += n; }
  value() { return this.v; }
}

class Histogram {
  constructor(max = 2048) { this.buf = new Float64Array(max); this.i = 0; this.n = 0; }
  observe(ms) {
    const idx = this.i++ % this.buf.length;
    this.buf[idx] = ms;
    if (this.n < this.buf.length) this.n++;
  }
  percentile(p) {
    if (this.n === 0) return 0;
    const arr = Array.from(this.buf.slice(0, this.n)).sort((a,b)=>a-b);
    const k = Math.min(arr.length - 1, Math.max(0, Math.floor((p/100) * (arr.length - 1))));
    return arr[k];
  }
}

class Stats {
  constructor() {
    this.counters = {
      dotenv_files_parsed_total: new Counter(),
      dotenv_bytes_parsed_total: new Counter(),
      dotenv_vars_applied_total: new Counter(),
      dotenv_expands_total: new Counter(),
      dotenv_reload_total: new Counter(),
      dotenv_errors_total: new Counter(),
      dotenv_warnings_total: new Counter(),
    };
    this.hists = {
      dotenv_parse_duration_ms: new Histogram(4096),
    };
    this._recentExplain = []; // ring in memory
    this._recentExplainCap = 200;
  }

  explainPush(entry) {
    this._recentExplain.push(entry);
    if (this._recentExplain.length > this._recentExplainCap) this._recentExplain.shift();
  }

  snapshot() {
    return {
      filesParsed: this.counters.dotenv_files_parsed_total.value(),
      bytesParsed: this.counters.dotenv_bytes_parsed_total.value(),
      varsApplied: this.counters.dotenv_vars_applied_total.value(),
      expands: this.counters.dotenv_expands_total.value(),
      reloads: this.counters.dotenv_reload_total.value(),
      parseMsP50: this.hists.dotenv_parse_duration_ms.percentile(50),
      parseMsP95: this.hists.dotenv_parse_duration_ms.percentile(95),
      parseMsP99: this.hists.dotenv_parse_duration_ms.percentile(99),
      recentExplain: this._recentExplain.slice(),
    };
  }
}

export default new Stats();

