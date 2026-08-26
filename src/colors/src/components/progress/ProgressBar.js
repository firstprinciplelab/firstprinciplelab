'use strict';

import { ComponentDisposedError } from '../../foundation/errors.js';
import { visibleLength } from '../../core/unicode/TerminalWidth.js';

let progressId = 0;
function clamp(value, min, max) { return Math.min(max, Math.max(min, value)); }
function isSession(value) {
  return !!(
    value &&
    typeof value.register === 'function' &&
    (typeof value.render === 'function' || typeof value.writeln === 'function')
  );
}

function applyStyle(style, value, session) {
  if (typeof style !== 'function') return value;
  return style(value, { forceLevel: session?.profile?.colorLevel });
}

function errorSnapshot(error) {
  if (!error) return null;
  return Object.freeze({
    name: error.name || 'Error',
    code: error.code || null,
    message: error.message || String(error),
  });
}

export class ProgressBar {
  constructor(sessionOrOptions = {}, maybeOptions = {}) {
    this.session = isSession(sessionOrOptions) ? sessionOrOptions : sessionOrOptions.session || null;
    const options = isSession(sessionOrOptions) ? maybeOptions : sessionOrOptions;
    this.total = Math.max(0, Number(options.total ?? 100));
    this.value = this.total > 0
      ? clamp(Number(options.value ?? options.current ?? 0), 0, this.total)
      : Math.max(0, Number(options.value ?? options.current ?? 0));
    this.width = Math.max(1, Number(options.width ?? 30) | 0);
    this.completeChar = String(options.completeChar ?? options.complete ?? '█');
    this.incompleteChar = String(options.incompleteChar ?? options.incomplete ?? '░');
    this.format = String(options.format ?? '{bar} {percent}% {value}/{total}');
    this.style = options.style || null;
    this.completeStyle = options.completeStyle || options.style || 'success';
    this.incompleteStyle = options.incompleteStyle || 'muted';
    this.id = options.id || `progress-${++progressId}`;
    this.clearOnComplete = options.clearOnComplete === true;
    this.renderThrottleMs = Math.max(0, Number(options.renderThrottleMs ?? 0));
    this.nonTTY = options.nonTTY || 'log'; // log | final | silent
    this.signal = options.signal || this.session?.signal || null;
    this._lastRenderAt = 0;
    this._lastOutput = '';
    this._lastError = null;
    this._disposed = false;
    this._finished = false;
    this._disposePromise = null;
    this._startedAt = Date.now();
    this._unregister = this.session?.register?.(this) || null;
    this._abortHandler = null;

    if (this.signal) {
      this._abortHandler = () => {
        void this.dispose().catch((error) => this._reportError(error, 'progress.abort-dispose'));
      };
      if (this.signal.aborted) this._abortHandler();
      else this.signal.addEventListener('abort', this._abortHandler, { once: true });
    }
  }

  get percent() { return this.total > 0 ? clamp(this.value / this.total, 0, 1) : 0; }
  get elapsedMs() { return Date.now() - this._startedAt; }
  get finished() { return this._finished; }

  start(total = undefined, value = undefined) {
    this._assertActive();
    if (Number.isFinite(Number(total))) this.total = Math.max(0, Number(total));
    if (Number.isFinite(Number(value))) {
      this.value = this.total > 0 ? clamp(Number(value), 0, this.total) : Math.max(0, Number(value));
    }
    this._renderFireAndForget({ force: true });
    return this;
  }

  setTotal(total) {
    this._assertActive();
    this.total = Math.max(0, Number(total) || 0);
    if (this.total > 0) this.value = clamp(this.value, 0, this.total);
    return this;
  }

  increment(amount = 1, metadata = {}) { return this.update(this.value + Number(amount || 0), metadata); }
  tick(amount = 1, metadata = {}) { return this.increment(amount, metadata); }

  update(value, metadata = {}) {
    this._assertActive();
    const numeric = Number(value) || 0;
    this.value = this.total > 0 ? clamp(numeric, 0, this.total) : Math.max(0, numeric);
    return this.render(metadata);
  }

  render(metadata = {}) {
    this._assertActive();
    const now = Date.now();
    if (this.renderThrottleMs && now - this._lastRenderAt < this.renderThrottleMs && metadata.force !== true) {
      return Promise.resolve({ throttled: true });
    }
    this._lastRenderAt = now;

    const done = clamp(Math.round(this.width * this.percent), 0, this.width);
    const runtime = this.session?.runtime;
    const completeStyle = typeof this.completeStyle === 'function' ? this.completeStyle : runtime?.resolveStyle?.(this.completeStyle);
    const incompleteStyle = typeof this.incompleteStyle === 'function' ? this.incompleteStyle : runtime?.resolveStyle?.(this.incompleteStyle);
    const complete = applyStyle(completeStyle, this.completeChar.repeat(done), this.session);
    const incomplete = applyStyle(incompleteStyle, this.incompleteChar.repeat(this.width - done), this.session);
    const bar = complete + incomplete;
    const percent = this.total > 0 ? Math.round(this.percent * 100) : 0;
    const rate = this.elapsedMs > 0 ? this.value / (this.elapsedMs / 1000) : 0;
    const etaMs = rate > 0 && this.total > this.value ? ((this.total - this.value) / rate) * 1000 : 0;

    let text = this.format
      .replaceAll('{bar}', bar).replaceAll(':bar', bar)
      .replaceAll('{percent}', String(percent)).replaceAll(':percent', `${percent}%`)
      .replaceAll('{value}', String(this.value)).replaceAll(':current', String(this.value))
      .replaceAll('{total}', String(this.total)).replaceAll(':total', String(this.total))
      .replaceAll('{elapsedMs}', String(Math.round(this.elapsedMs)))
      .replaceAll('{etaMs}', String(Math.round(etaMs)))
      .replaceAll('{rate}', String(Number(rate.toFixed(2))))
      .replaceAll('{message}', String(metadata.message ?? ''));
    const outerStyle = typeof this.style === 'function' ? this.style : runtime?.resolveStyle?.(this.style);
    text = applyStyle(outerStyle, text, this.session);
    this._lastOutput = text;

    if (!this.session) return text;

    try {
      let operation;
      if (!this.session.profile?.isTTY) {
        if (this.nonTTY === 'silent' || (this.nonTTY === 'final' && metadata.final !== true)) {
          return Promise.resolve({ written: false, reason: 'non_tty_policy' });
        }
        operation = this.session.writeln(text, { coalesceKey: `${this.id}:log` });
      } else {
        operation = this.session.render(this.id, `\r${text}`);
      }

      return Promise.resolve(operation).catch((error) => {
        this._reportError(error, 'progress.render');
        throw error;
      });
    } catch (error) {
      this._reportError(error, 'progress.render');
      throw error;
    }
  }

  async finish(metadata = {}) {
    this._assertActive();
    this._finished = true;
    if (this.total > 0) this.value = this.total;
    await this.render({ ...metadata, force: true, final: true });
    if (this.session?.profile?.isTTY) {
      if (this.clearOnComplete) await this.session.clearLine();
      else await this.session.writeln('');
    }
    return this;
  }

  complete(metadata = {}) { return this.finish(metadata); }

  async stop(metadata = {}) {
    if (metadata.complete === true) return this.finish(metadata);
    if (metadata.message != null) await this.render({ ...metadata, force: true, final: true });
    return this;
  }

  async dispose() {
    if (this._disposePromise) return this._disposePromise;
    if (this._disposed) return;

    this._disposePromise = (async () => {
      this._disposed = true;
      let failure = null;
      if (this.signal && this._abortHandler) {
        try { this.signal.removeEventListener('abort', this._abortHandler); }
        catch (error) { this._reportError(error, 'progress.dispose.abort-listener'); failure ||= error; }
      }
      try { this._unregister?.(); }
      catch (error) { this._reportError(error, 'progress.dispose.unregister'); failure ||= error; }
      this._unregister = null;
      if (failure) throw failure;
    })();

    try { await this._disposePromise; }
    finally { this._disposePromise = null; }
  }

  snapshot() {
    return {
      id: this.id,
      total: this.total,
      value: this.value,
      percent: Math.round(this.percent * 100),
      elapsedMs: this.elapsedMs,
      visibleWidth: visibleLength(this._lastOutput),
      finished: this._finished,
      disposed: this._disposed,
      lastError: errorSnapshot(this._lastError),
    };
  }

  _renderFireAndForget(metadata) {
    try {
      const result = this.render(metadata);
      if (result && typeof result.then === 'function') void result.catch(() => {});
    } catch {
      // render() has already recorded the failure.
    }
  }

  _reportError(error, where) {
    this._lastError = error;
    try { this.session?.metrics?.recordError?.(error, where); } catch {}
    try { this.session?.emit?.('component:error', error, { component: 'progress', id: this.id, where }); } catch {}
  }

  _assertActive() { if (this._disposed) throw new ComponentDisposedError(); }
}

export default ProgressBar;
