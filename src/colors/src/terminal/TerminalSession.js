'use strict';

import { EventEmitter } from 'node:events';
import { TerminalWriter } from './TerminalWriter.js';
import { RenderScheduler } from './RenderScheduler.js';
import { SignalManager } from './SignalManager.js';
import { CursorManager } from './CursorManager.js';
import { InputManager } from './InputManager.js';
import { ScreenDiffer } from './ScreenDiffer.js';
import { TerminalProfile } from '../capability/TerminalProfile.js';

const CLEAR_LINE = '\x1b[2K';
const ALT_ENTER = '\x1b[?1049h\x1b[H';
const ALT_LEAVE = '\x1b[?1049l';
let sessionId = 0;

export class TerminalSession extends EventEmitter {
  constructor(options = {}) {
    super();
    this.id = ++sessionId;
    this.runtime = options.runtime || null;
    this.stream = options.stream || process.stdout;
    this.inputStream = options.inputStream || process.stdin;
    this.metrics = options.metrics || null;
    this.profile = options.profile instanceof TerminalProfile
      ? options.profile
      : new TerminalProfile({ ...options, stream: this.stream, detector: options.detector });
    this.writer = options.writer || new TerminalWriter(this.stream, { ...options, metrics: this.metrics });
    this.scheduler = options.scheduler || new RenderScheduler({
      fps: options.fps,
      budgetMs: options.renderBudgetMs,
      unref: options.autoUnref,
      metrics: this.metrics,
    });
    this.cursor = options.cursor || new CursorManager(this.writer);
    this.input = options.input || new InputManager(this.inputStream, options.inputOptions);
    this.screenDiffer = options.screenDiffer || new ScreenDiffer();
    this.signals = options.signalManager || new SignalManager({ signals: options.signals });
    this.abortController = new AbortController();
    this._disposed = false;
    this._disposePromise = null;
    this._disposeResult = null;
    this._components = new Set();
    this._alternateScreen = false;
    this._signalDisposer = null;
    this._resizeHandler = () => {
      try {
        this.profile.refresh();
        this.emit('resize', this.profile.snapshot());
        this.metrics?.increment?.('terminal_resize_total');
      } catch (error) {
        this.metrics?.recordError?.(error, 'terminal.resize');
        try { this.emit('terminal:error', error, { where: 'terminal.resize' }); } catch {}
      }
    };

    this.stream?.on?.('resize', this._resizeHandler);
    if (options.handleSignals === true) {
      this._signalDisposer = this.signals.register((signal) => {
        try { this.emit('signal', signal); }
        catch (error) { this.metrics?.recordError?.(error, 'terminal.signal-listener'); }
        void this.dispose({ flush: false }).catch((error) => {
          this.metrics?.recordError?.(error, 'terminal.signal-dispose');
          try { this.emit('terminal:error', error, { where: 'terminal.signal-dispose', signal }); } catch {}
        });
      });
    }

    this.metrics?.increment?.('terminal_sessions_created_total');
    this.metrics?.addGauge?.('terminal_sessions_active', 1);
  }

  get signal() { return this.abortController.signal; }
  get disposed() { return this._disposed; }
  get columns() { return this.profile.refresh().columns; }
  get rows() { return this.profile.refresh().rows; }

  write(value, options = {}) { return this.writer.write(value, options); }
  writeln(value = '', options = {}) { return this.writer.writeln(value, options); }
  requestFrame(key, render) { return this.scheduler.request(`${this.id}:${String(key)}`, render); }

  render(key, value, options = {}) {
    const id = `${this.id}:${String(key)}`;
    return this.scheduler.schedule(id, () => this.writer.write(value, {
      ...options,
      coalesceKey: options.coalesceKey || id,
    }));
  }

  async renderScreen(lines, options = {}) {
    const next = Array.isArray(lines) ? lines : String(lines ?? '').split('\n');
    if (!this.profile.isTTY) return this.writeln(next.join('\n'));
    const diff = this.screenDiffer.diff(next, options);
    if (!diff) return { written: false, unchanged: true };
    return this.render('screen', diff, { coalesceKey: `${this.id}:screen` });
  }

  async interrupt(value) {
    if (!this.profile.isTTY) return this.writeln(value);
    await this.writer.write(`\r${CLEAR_LINE}${String(value ?? '')}\n`);
    const previous = this.screenDiffer.snapshot();
    this.screenDiffer.reset();
    if (previous.length) await this.renderScreen(previous);
  }

  hideCursor(owner = this) { return this.profile.isTTY ? this.cursor.hide(owner) : Promise.resolve(); }
  showCursor(owner = this) { return this.profile.isTTY ? this.cursor.show(owner) : Promise.resolve(); }
  clearLine() { return this.profile.isTTY ? this.cursor.clearLine() : Promise.resolve(); }

  moveCursor(dx = 0, dy = 0) {
    if (!this.profile.isTTY) return Promise.resolve();
    const operations = [];
    if (dy < 0) operations.push(this.cursor.up(Math.abs(dy)));
    if (dy > 0) operations.push(this.cursor.down(dy));
    if (dx > 0) operations.push(this.cursor.right(dx));
    if (dx < 0) operations.push(this.cursor.left(Math.abs(dx)));
    return Promise.all(operations);
  }

  async enterAlternateScreen() {
    if (!this.profile.isTTY || this._alternateScreen) return;
    this._alternateScreen = true;
    this.screenDiffer.reset();
    await this.writer.write(ALT_ENTER, { coalesceKey: `${this.id}:alternate-screen` });
  }

  async leaveAlternateScreen() {
    if (!this.profile.isTTY || !this._alternateScreen) return;
    this._alternateScreen = false;
    this.screenDiffer.reset();
    await this.writer.write(ALT_LEAVE, { coalesceKey: `${this.id}:alternate-screen` });
  }

  register(component) {
    if (component) this._components.add(component);
    this.metrics?.gauge?.('terminal_components_active', this._components.size);
    return () => this.unregister(component);
  }

  unregister(component) {
    const changed = this._components.delete(component);
    this.metrics?.gauge?.('terminal_components_active', this._components.size);
    return changed;
  }

  async flush() {
    await this.scheduler.flush();
    await this.writer.flush();
  }

  health() {
    return {
      id: this.id,
      disposed: this._disposed,
      alternateScreen: this._alternateScreen,
      profile: this.profile.snapshot(),
      writer: this.writer.snapshot(),
      scheduler: this.scheduler.snapshot(),
      cursor: this.cursor.snapshot(),
      signalHandlers: SignalManager.snapshot(),
      components: this._components.size,
    };
  }

  snapshot() { return this.health(); }

  async dispose(options = {}) {
    if (this._disposePromise) return this._disposePromise;
    if (this._disposeResult) return this._disposeResult;

    this._disposePromise = (async () => {
      this._disposed = true;
      const errors = [];
      const capture = (error, where) => {
        errors.push({ error, where });
        this.metrics?.recordError?.(error, where);
      };

      try { this.abortController.abort(options.reason || new Error('Terminal session disposed.')); }
      catch (error) { capture(error, 'terminal.abort'); }
      try { this.emit('disposing'); }
      catch (error) { capture(error, 'terminal.disposing-listener'); }

      try { this.stream?.removeListener?.('resize', this._resizeHandler); }
      catch (error) { capture(error, 'terminal.resize-listener'); }
      try { this._signalDisposer?.(); }
      catch (error) { capture(error, 'terminal.signal-disposer'); }
      this._signalDisposer = null;
      try { this.signals.dispose(); }
      catch (error) { capture(error, 'terminal.signals'); }
      try { this.input.close(); }
      catch (error) { capture(error, 'terminal.input'); }

      const components = Array.from(this._components).reverse();
      this._components.clear();
      for (const component of components) {
        try { await component?.dispose?.(); }
        catch (error) { capture(error, 'component.dispose'); }
      }

      if (options.flush !== false) {
        try { await this.scheduler.flush(); }
        catch (error) { capture(error, 'terminal.scheduler.flush'); }
      }
      try { await this.scheduler.shutdown?.(); }
      catch (error) { capture(error, 'terminal.scheduler.shutdown'); }

      // Leave the alternate buffer before restoring the normal-screen cursor.
      try { await this.leaveAlternateScreen(); }
      catch (error) { capture(error, 'terminal.alternate-screen'); }
      try { await this.cursor.restoreAll(); }
      catch (error) { capture(error, 'terminal.cursor'); }
      try { await this.writer.close({ flush: options.flush !== false }); }
      catch (error) { capture(error, 'terminal.writer'); }

      this.metrics?.gauge?.('terminal_components_active', 0);
      this.metrics?.addGauge?.('terminal_sessions_active', -1);
      this.metrics?.increment?.('terminal_sessions_disposed_total');

      try { this.emit('disposed'); }
      catch (error) { capture(error, 'terminal.disposed-listener'); }
      this.removeAllListeners();

      const result = Object.freeze({
        disposed: true,
        errors: Object.freeze(errors.map(({ error, where }) => Object.freeze({
          where,
          name: error?.name || 'Error',
          code: error?.code || null,
          message: error?.message || String(error),
        }))),
      });
      this._disposeResult = result;

      const strict = this.runtime?.config?.get?.('profile') === 'strict';
      if (errors.length && (options.throwOnError === true || strict)) {
        throw new AggregateError(errors.map((entry) => entry.error), `Terminal session ${this.id} disposal failed.`);
      }
      return result;
    })();

    try { return await this._disposePromise; }
    finally { this._disposePromise = null; }
  }

  async close(options = {}) { return this.dispose(options); }
}

if (typeof Symbol.dispose === 'symbol') {
  Object.defineProperty(TerminalSession.prototype, Symbol.dispose, { value() { void this.dispose(); } });
}
if (typeof Symbol.asyncDispose === 'symbol') {
  Object.defineProperty(TerminalSession.prototype, Symbol.asyncDispose, { value() { return this.dispose(); } });
}

export default TerminalSession;
