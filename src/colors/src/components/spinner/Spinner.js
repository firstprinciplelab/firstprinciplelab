'use strict';

import { ComponentDisposedError } from '../../foundation/errors.js';

const DEFAULT_FRAMES = Object.freeze(['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏']);
let spinnerId = 0;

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

export class Spinner {
  constructor(sessionOrOptions = {}, maybeOptions = {}) {
    this.session = isSession(sessionOrOptions) ? sessionOrOptions : sessionOrOptions.session || null;
    const options = isSession(sessionOrOptions) ? maybeOptions : sessionOrOptions;
    this.frames = Array.isArray(options.frames) && options.frames.length ? options.frames.map(String) : DEFAULT_FRAMES;
    this.intervalMs = Math.max(16, Number(options.intervalMs ?? options.interval ?? 80));
    this.text = String(options.text ?? 'Working');
    this.style = options.style || null;
    this.frameStyle = options.frameStyle || options.style || 'accent';
    this.id = options.id || `spinner-${++spinnerId}`;
    this.unref = options.unref !== false;
    this.nonTTY = options.nonTTY || 'final'; // final | log | silent
    this.signal = options.signal || this.session?.signal || null;
    this.clock = options.clock || globalThis;
    this._index = 0;
    this._timer = null;
    this._disposed = false;
    this._disposePromise = null;
    this._tickPromise = null;
    this._lastError = null;
    this._unregister = this.session?.register?.(this) || null;
    this._abortHandler = null;

    if (this.signal) {
      this._abortHandler = () => {
        void this.dispose().catch((error) => this._reportError(error, 'spinner.abort-dispose'));
      };
      if (this.signal.aborted) this._abortHandler();
      else this.signal.addEventListener('abort', this._abortHandler, { once: true });
    }
  }

  get running() { return this._timer !== null; }

  start(text = undefined) {
    this._assertActive();
    if (text !== undefined) this.text = String(text);
    if (this._timer) return this;

    void this._scheduleTick();
    this._timer = this.clock.setInterval(() => { void this._scheduleTick(); }, this.intervalMs);
    if (this.unref) this._timer?.unref?.();
    return this;
  }

  updateText(value) {
    this._assertActive();
    this.text = String(value ?? '');
    if (!this.running) void this._scheduleTick();
    return this;
  }

  async stop(finalText = null, options = {}) {
    if (this._timer) this.clock.clearInterval(this._timer);
    this._timer = null;

    // A final status must never be overwritten by an older frame that was already
    // in flight when stop() was called.
    if (this._tickPromise) await this._tickPromise;

    if (finalText != null && this.session) {
      try {
        if (this.session.profile?.isTTY) {
          await this.session.render(this.id, `\r${String(finalText)}`);
          if (options.newline !== false) await this.session.writeln('');
        } else if (this.nonTTY !== 'silent') {
          await this.session.writeln(String(finalText));
        }
      } catch (error) {
        this._reportError(error, 'spinner.stop');
        throw error;
      }
    }
    return this;
  }

  succeed(text = 'Done') { return this._finish('success', '✔', text); }
  fail(text = 'Failed') { return this._finish('error', '✖', text); }
  warn(text = 'Warning') { return this._finish('warning', '▲', text); }
  info(text = 'Info') { return this._finish('info', 'ℹ', text); }

  async _finish(role, symbol, text) {
    const style = this.session?.runtime?.role?.(role);
    return this.stop(applyStyle(style, `${symbol} ${text}`, this.session));
  }

  async dispose() {
    if (this._disposePromise) return this._disposePromise;
    if (this._disposed) return;

    this._disposePromise = (async () => {
      let failure = null;
      try {
        await this.stop();
      } catch (error) {
        failure = error;
        this._reportError(error, 'spinner.dispose.stop');
      } finally {
        this._disposed = true;
        if (this.signal && this._abortHandler) {
          try { this.signal.removeEventListener('abort', this._abortHandler); }
          catch (error) { this._reportError(error, 'spinner.dispose.abort-listener'); }
        }
        try { this._unregister?.(); }
        catch (error) {
          this._reportError(error, 'spinner.dispose.unregister');
          failure ||= error;
        }
        this._unregister = null;
      }

      if (failure) throw failure;
    })();

    try { await this._disposePromise; }
    finally { this._disposePromise = null; }
  }

  snapshot() {
    return {
      id: this.id,
      text: this.text,
      running: this.running,
      frame: this._index,
      disposed: this._disposed,
      lastError: errorSnapshot(this._lastError),
    };
  }

  _scheduleTick() {
    if (this._disposed) return Promise.resolve(null);
    if (this._tickPromise) return this._tickPromise;

    const promise = this._tick()
      .catch((error) => {
        this._reportError(error, 'spinner.tick');
        return null;
      })
      .finally(() => {
        if (this._tickPromise === promise) this._tickPromise = null;
      });

    this._tickPromise = promise;
    return promise;
  }

  async _tick() {
    if (this._disposed) return null;

    const frame = this.frames[this._index++ % this.frames.length];
    const runtime = this.session?.runtime;
    const frameStyle = typeof this.frameStyle === 'function' ? this.frameStyle : runtime?.resolveStyle?.(this.frameStyle);
    const outerStyle = typeof this.style === 'function' ? this.style : runtime?.resolveStyle?.(this.style);
    const styledFrame = applyStyle(frameStyle, frame, this.session);
    const output = applyStyle(outerStyle, `${styledFrame} ${this.text}`, this.session);

    if (!this.session) return output;
    if (!this.session.profile?.isTTY) {
      if (this.nonTTY === 'log') await this.session.writeln(output);
      return output;
    }

    await this.session.render(this.id, `\r${output}`);
    return output;
  }

  _reportError(error, where) {
    this._lastError = error;
    try { this.session?.metrics?.recordError?.(error, where); } catch {}
    try { this.session?.emit?.('component:error', error, { component: 'spinner', id: this.id, where }); } catch {}
  }

  _assertActive() { if (this._disposed) throw new ComponentDisposedError(); }
}

export default Spinner;
