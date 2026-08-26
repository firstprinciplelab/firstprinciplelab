
'use strict';
import { registerLegacyCleanup, registerLegacyProcessCleanup } from "../../../terminal/legacy.js";
import { createRequire as __createRequire } from 'node:module';
const require = __createRequire(import.meta.url);

import { RenderScheduler } from "../scheduler/index.js";
import { visibleLength, sliceVisible } from "../width/index.js";
import { compileFormat, defaultTokens, installBuiltins, humanTime } from "../tokens/index.js";
import { DefaultTheme } from "../theme/index.js";
import { HookBus, PluginHost } from "../hooks/index.js";

// moved import for { RenderScheduler }// moved import for { visibleLength, sliceVisible }// moved import for { compileFormat, defaultTokens, installBuiltins, humanTime }// moved import for { DefaultTheme }// moved import for { HookBus, PluginHost }

/** Global cursor manager (idempotent) */
const Cursor = (() => {
  let hidden = false;
  let armed = false;
  const showSeq = '\x1b[?25h';
  const hideSeq = '\x1b[?25l';
  function hide(stream) {
    if (hidden === true) return;
    hidden = true;
    if (stream && typeof stream.write === 'function') stream.write(hideSeq);
    arm();
  }
  function show(stream) {
    if (hidden === false) return;
    hidden = false;
    if (stream && typeof stream.write === 'function') stream.write(showSeq);
  }
  function arm() {
    if (armed === true) return;
    armed = true;
    const restore = () => { try { show(process.stderr); show(process.stdout); } catch (_) {} };
    registerLegacyProcessCleanup(restore);
    registerLegacyCleanup(restore);
  }
  return { hide, show };
})();

function pickStream(opts) {
  const a = opts && opts.stream ? opts.stream : null;
  if (a && typeof a.write === 'function') return a;
  const stderrTTY = (process.stderr && process.stderr.isTTY === true);
  return stderrTTY ? process.stderr : process.stdout;
}

function isTTY(stream, ciMode) {
  if (ciMode === true) return false;
  return (stream && stream.isTTY === true);
}

function getColors() {
  try { return require('../../colors'); } catch (e) { return null; }
}

class ProgressBar {
  constructor(opts = {}) {
    // Options
    this.stream = pickStream(opts);
    this.ciMode = opts.ciMode === true;
    this.tty = isTTY(this.stream, this.ciMode);
    this.level = (typeof opts.level === 'number') ? opts.level : null;

    this.total = (typeof opts.total === 'number') ? opts.total : 0; // 0 → indeterminate
    this.value = 0;
    this.width = (typeof opts.width === 'number') ? opts.width : 0; // 0 → auto
    this.align = (opts.align === 'center' || opts.align === 'right') ? opts.align : 'left';
    this.rateWindow = (typeof opts.rateWindow === 'number') ? opts.rateWindow : 30;
    this.throttleMs = (typeof opts.throttleMs === 'number') ? opts.throttleMs : 50;
    this.minDelta = (typeof opts.minDelta === 'number') ? opts.minDelta : 0;
    this.clearOnComplete = (typeof opts.clearOnComplete === 'boolean') ? opts.clearOnComplete : (this.tty === true);
    this.hideCursor = (opts.hideCursor === false) ? false : (this.tty === true);
    this.theme = (opts.theme && typeof opts.theme === 'object') ? opts.theme : DefaultTheme;
    this.tokens = defaultTokens();
    installBuiltins(this.tokens);
    if (opts.tokens && typeof opts.tokens === 'object') {
      const names = Object.keys(opts.tokens);
      for (let i = 0; i < names.length; i += 1) {
        const k = names[i];
        if (typeof opts.tokens[k] === 'function') this.tokens[k] = opts.tokens[k];
      }
    }
    this.name = typeof opts.name === 'string' ? opts.name : '';
    this.msg = '';

    const defaultFmt = '{spinner} {bar} {percent} {value}/{total} ETA {eta} {msg}';
    this.fmt = typeof opts.fmt === 'string' ? opts.fmt : defaultFmt;
    this.ast = compileFormat(this.fmt);

    // Timing & rate
    this._t0 = Date.now();
    this._lastTs = this._t0;
    this._samples = []; // [{t,v}]
    this._eta = -1;

    // Scheduler & buffers
    this._sched = new RenderScheduler({ stream: this.stream, throttleMs: this.throttleMs });
    this._pendingFrame = '';
    this._lastRenderedValue = -1;

    // Hooks/plugins
    this._bus = new HookBus();
    this._plugins = new PluginHost();
    this._plugins.applyTo(this._bus);

    // Observability
    this._frames = 0;
    this._skipped = { throttle: 0, backpressure: 0, minDelta: 0 };
    this._bytesOut = 0;
    this._explain = []; // last N
    this._explainN = 32;

    // Cursor
    if (this.hideCursor === true) Cursor.hide(this.stream);

    // Resize
    this._cols = (typeof this.stream.columns === 'number') ? this.stream.columns : 80;
    this._onResize = () => {
      const c = (typeof this.stream.columns === 'number') ? this.stream.columns : this._cols;
      this._cols = c;
      this._bus.run('onResize', c);
      this.render(true);
    };
    if (typeof this.stream.on === 'function') this.stream.on('resize', this._onResize);

    // Non-TTY cadence (log every ~500ms)
    this._nonTtyLastLog = 0;
    this._nonTtyLogEvery = 500;
  }

  hooks(h) { this._bus.add(h); return this; }
  use(plugin, opts) { this._plugins.use(plugin, opts); this._plugins.applyTo(this._bus); return this; }

  setTotal(n) { if (typeof n === 'number' && n >= 0) this.total = n; return this; }
  message(m) { this.msg = String(m); return this; }
  set(v, payload) { return this.update(v, payload); }

  tick(delta = 1, payload) {
    const nv = this.value + (typeof delta === 'number' ? delta : 1);
    return this.update(nv, payload);
  }

  update(v, payload) {
    const now = Date.now();
    const sv = (typeof v === 'number') ? v : this.value;
    if (payload && typeof payload === 'object') this._payload = payload;

    const delta = sv - this.value;
    this.value = sv < 0 ? 0 : sv;

    // Rate samples
    this._samples.push({ t: now, v: this.value });
    if (this._samples.length > this.rateWindow) this._samples.shift();

    // ETA
    if (this.total > 0) {
      const first = this._samples[0];
      if (first && this.value > first.v) {
        const dv = this.value - first.v;
        const dt = now - first.t;
        const rate = dv > 0 && dt > 0 ? dv / (dt / 1000) : 0; // units/s
        if (rate > 0) {
          this._eta = (this.total - this.value) / rate * 1000;
        }
        this._rate = rate;
      }
    }

    this._bus.run('onTick', delta, this._ctx(now, delta));
    // Throttle & minDelta
    if (this.minDelta > 0 && Math.abs(this.value - this._lastRenderedValue) < this.minDelta) {
      this._skipped.minDelta += 1;
      return this;
    }
    this.render(false);
    return this;
  }

  /** Context passed to token resolvers */
  _ctx(now, delta) {
    const elapsedMs = now - this._t0;
    const etaMs = this._eta >= 0 ? Math.max(0, Math.round(this._eta)) : -1;
    const speedBytes = (this._rateBytes && this._rateBytes > 0) ? this._rateBytes : 0;
    const rate = (this._rate && this._rate > 0) ? this._rate : 0;
    const columns = this._cols;

    // Private helpers for tokens
    const ctx = {
      value: this.value,
      total: this.total,
      delta: (typeof delta === 'number') ? delta : 0,
      elapsedMs,
      etaMs,
      rate,
      speedBytes,
      payload: this._payload,
      columns,
      name: this.name,
      msg: this.msg,
      __spinner: () => this._spinner(),
      __bar: () => this._renderBar(),
    };
    return ctx;
  }

  _spinner() {
    const arr = Array.isArray(this.theme.spinner) ? this.theme.spinner : [];
    if (arr.length === 0) return '';
    const idx = Math.floor((Date.now() / 80)) % arr.length;
    return arr[idx];
  }

  _renderBar() {
    // compute budget
    const cols = this._cols;
    const staticParts = this._staticPrefixSuffix || this._computeStatic();
    const budget = Math.max(0, cols - staticParts.otherWidth);
    const width = this.width > 0 ? Math.min(this.width, budget) : budget;

    let frac = 0;
    if (this.total > 0) frac = Math.max(0, Math.min(1, this.value / this.total));
    // Indeterminate: bounce head
    let headPos = -1;
    if (this.total === 0) {
      const period = Math.max(1, width);
      headPos = Math.floor((Date.now() / 100) % period);
    }

    const done = this.total > 0 ? Math.round(frac * width) : 0;
    const head = headPos >= 0 ? headPos : Math.max(0, Math.min(width - 1, done - 1));
    let out = '';
    for (let i = 0; i < width; i += 1) {
      if (i < done && this.total > 0) {
        out += this.theme.symbols.complete;
      } else if (i === head) {
        out += this.theme.symbols.head;
      } else {
        out += this.theme.symbols.incomplete;
      }
    }
    // Style passes (avoid splitting graphemes)
    const styled = this.theme.barComplete(out.slice(0, done))
      + this.theme.barHead(out.slice(done, done + 1))
      + this.theme.barIncomplete(out.slice(done + 1));
    return styled;
  }

  _computeStatic() {
    // Compute width of everything except {bar}; cache per frame conditions
    let other = '';
    for (let i = 0; i < this.ast.length; i += 1) {
      const n = this.ast[i];
      if (n.type === 'str') other += n.value;
      else if (n.type === 'tok' && n.name !== 'bar') other += `~${n.name}~`; // approximate
    }
    const otherWidth = visibleLength(other);
    this._staticPrefixSuffix = { otherWidth };
    return this._staticPrefixSuffix;
  }

  _frame(now) {
    const ctx = this._ctx(now, 0);
    let parts = '';
    for (let i = 0; i < this.ast.length; i += 1) {
      const n = this.ast[i];
      if (n.type === 'str') { parts += n.value; continue; }
      const fn = this.tokens[n.name];
      if (typeof fn === 'function') {
        const v0 = fn(ctx);
        parts += (typeof v0 === 'string') ? v0 : String(v0);
      }
    }

    // Align within columns if needed
    const len = visibleLength(parts);
    if (this.align === 'right' && len < this._cols) {
      const pad = ' '.repeat(this._cols - len);
      parts = pad + parts;
    } else if (this.align === 'center' && len < this._cols) {
      const l = Math.floor((this._cols - len) / 2);
      const r = this._cols - len - l;
      parts = ' '.repeat(l) + parts + ' '.repeat(r);
    } else if (len > this._cols) {
      parts = sliceVisible(parts, this._cols);
    }

    return parts;
  }

  render(force) {
    const now = Date.now();
    if (this.tty === false) {
      // Non‑TTY: periodic log line
      if (force === true || now - this._nonTtyLastLog >= this._nonTtyLogEvery) {
        this._nonTtyLastLog = now;
        const line = this._plainLine(now);
        this.stream.write(line + '\n');
        this._frames += 1;
        this._bytesOut += line.length + 1;
      }
      return;
    }

    if (force !== true) {
      const delta = Math.abs(this.value - this._lastRenderedValue);
      if (this.minDelta > 0 && delta < this.minDelta) {
        this._skipped.minDelta += 1;
        return;
      }
      this._sched.schedule(() => this._draw(now));
      const st = this._sched.stats();
      this._skipped.throttle += st.throttleDrops;
      this._skipped.backpressure += st.backpressureDrops;
      return;
    }
    this._draw(now);
  }

  _draw(now) {
    this._bus.run('beforeRender', this);
    const frame = this._frame(now);
    const out = '\x1b[2K\r' + frame; // clear line + CR + frame
    this._sched.write(out);
    this._frames += 1;
    this._bytesOut += out.length;
    this._lastRenderedValue = this.value;

    // explain
    if (this._explain.length >= this._explainN) this._explain.shift();
    this._explain.push({ t: now, len: visibleLength(frame), cols: this._cols });

    // done?
    if (this.isComplete() === true && this.clearOnComplete === true) {
      this.stop(true);
    }
    this._bus.run('afterRender', this);
  }

  _plainLine(now) {
    const pct = (this.total > 0) ? Math.min(100, Math.floor((this.value / this.total) * 100)) : 0;
    const elapsed = humanTime(now - this._t0);
    const eta = (this._eta >= 0) ? humanTime(this._eta) : '';
    const base = `${this.name ? this.name + ' ' : ''}${pct}% ${this.value}${this.total > 0 ? '/' + this.total : ''} ${eta ? 'ETA ' + eta + ' ' : ''}${this.msg}`;
    return base.trim();
  }

  interrupt(line) {
    if (typeof line !== 'string') return;
    if (this.tty === false) { this.stream.write(line + '\n'); return; }
    // Move to new line above, print, then redraw
    const out = '\x1b[2K\r' + '\n' + line + '\n';
    this._sched.write(out);
    this.render(true);
  }

  stop(clear) {
    if (this.tty === true) {
      if (clear === true || (clear == null && this.clearOnComplete === true)) {
        this._sched.write('\x1b[2K\r');
      } else {
        this._sched.write('\n');
      }
      if (this.hideCursor === true) Cursor.show(this.stream);
      if (typeof this.stream.removeListener === 'function' && this._onResize) {
        this.stream.removeListener('resize', this._onResize);
      }
    } else {
      this.stream.write('\n');
    }
    this._bus.run('onStop', this.stats());
  }

  isComplete() {
    if (this.total <= 0) return false;
    return this.value >= this.total;
  }

  stats() {
    return {
      frames: this._frames,
      skipped: this._skipped,
      bytesOut: this._bytesOut,
      elapsedMs: Date.now() - this._t0,
      etaMs: this._eta,
      rate: (this._rate && this._rate > 0) ? this._rate : 0,
      backpressure: this._sched.stats().backpressure,
    };
  }

  explain() {
    return this._explain.slice(0);
  }
}

export default { ProgressBar };
