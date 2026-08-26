'use strict';

import { ScreenBuffer } from '../../terminal/ScreenBuffer.js';
import { truncate } from '../../core/unicode/TerminalWidth.js';

function errorSnapshot(error) {
  if (!error) return null;
  return Object.freeze({
    name: error.name || 'Error',
    code: error.code || null,
    message: error.message || String(error),
  });
}

export class Dashboard {
  constructor(session, options = {}) {
    if (!session || typeof session.renderScreen !== 'function') {
      throw new TypeError('Dashboard requires a TerminalSession.');
    }
    this.session = session;
    this.options = {
      intervalMs: Math.max(50, Number(options.intervalMs ?? 500)),
      alternateScreen: options.alternateScreen !== false,
      unref: options.unref !== false,
      title: String(options.title ?? 'RawNode Dashboard'),
      clock: options.clock || globalThis,
    };
    this.panels = new Map();
    this.running = false;
    this.disposed = false;
    this.timer = null;
    this._rendering = null;
    this._rerenderRequested = false;
    this._lastError = null;
    this._disposePromise = null;
    this._disposers = [];
    this._unregister = this.session.register(this);
    this._resizeHandler = () => { if (this.running) this._requestRender('resize'); };
    this.session.on?.('resize', this._resizeHandler);
    this.onDispose(() => this.session.off?.('resize', this._resizeHandler));
  }

  onDispose(fn) {
    if (typeof fn === 'function') this._disposers.push(fn);
    return this;
  }

  panel(name, renderer, options = {}) {
    if (typeof renderer !== 'function') throw new TypeError('Dashboard panel renderer must be a function.');
    this.panels.set(String(name), { renderer, options: { ...options } });
    if (this.running) this._requestRender('panel');
    return this;
  }

  remove(name) {
    const changed = this.panels.delete(String(name));
    if (changed && this.running) this._requestRender('remove');
    return changed;
  }

  async start() {
    if (this.disposed) throw new Error('Dashboard is disposed.');
    if (this.running) return this;
    this.running = true;
    try {
      if (this.options.alternateScreen) await this.session.enterAlternateScreen();
      await this.render();
      this.timer = this.options.clock.setInterval(() => this._requestRender('interval'), this.options.intervalMs);
      if (this.options.unref) this.timer?.unref?.();
      return this;
    } catch (error) {
      this.running = false;
      this._reportError(error, 'dashboard.start');
      throw error;
    }
  }

  async render() {
    if (this.disposed) return null;
    if (this._rendering) {
      this._rerenderRequested = true;
      return this._rendering;
    }

    const operation = this._render();
    this._rendering = operation;
    try {
      return await operation;
    } catch (error) {
      this._reportError(error, 'dashboard.render');
      throw error;
    } finally {
      if (this._rendering === operation) this._rendering = null;
      if (this._rerenderRequested && !this.disposed) {
        this._rerenderRequested = false;
        queueMicrotask(() => this._requestRender('queued'));
      }
    }
  }

  async _render() {
    const width = this.session.columns;
    const height = this.session.rows;
    const screen = new ScreenBuffer(width, height);
    const titleStyle = this.session.runtime?.role?.('heading');
    const rawTitle = truncate(this.options.title, width, { preserveAnsi: true });
    const title = typeof titleStyle === 'function'
      ? titleStyle(rawTitle, { forceLevel: this.session.profile.colorLevel })
      : rawTitle;
    screen.write(0, 0, title);

    let row = 2;
    for (const [name, panel] of this.panels) {
      if (row >= height) break;
      let output;
      try {
        output = await panel.renderer({
          session: this.session,
          signal: this.session.signal,
          width,
          height: height - row,
          name,
        });
      } catch (error) {
        this._reportError(error, `dashboard.panel:${name}`);
        const style = this.session.runtime?.role?.('error');
        const message = `Panel '${name}' failed: ${error.message}`;
        output = typeof style === 'function'
          ? style(message, { forceLevel: this.session.profile.colorLevel })
          : message;
      }

      const lines = String(output ?? '').split('\n');
      const maxRows = Math.max(1, Number(panel.options.rows ?? lines.length) | 0);
      for (let index = 0; index < Math.min(lines.length, maxRows, height - row); index++) {
        screen.write(row + index, 0, truncate(lines[index], width, { preserveAnsi: true }));
      }
      row += maxRows + 1;
    }

    return this.session.renderScreen(screen.snapshot());
  }

  async stop() {
    if (this.timer) this.options.clock.clearInterval(this.timer);
    this.timer = null;
    this.running = false;
    if (this._rendering) {
      try { await this._rendering; } catch {}
    }
    if (this.options.alternateScreen) {
      try { await this.session.leaveAlternateScreen(); }
      catch (error) { this._reportError(error, 'dashboard.stop.alternate-screen'); throw error; }
    }
    return this;
  }

  async dispose() {
    if (this._disposePromise) return this._disposePromise;
    if (this.disposed) return;

    this._disposePromise = (async () => {
      this.disposed = true;
      const failures = [];
      try { await this.stop(); }
      catch (error) { failures.push(error); }

      try { this._unregister?.(); }
      catch (error) { this._reportError(error, 'dashboard.dispose.unregister'); failures.push(error); }
      this._unregister = null;

      for (const fn of this._disposers.splice(0).reverse()) {
        try { await fn(); }
        catch (error) {
          this._reportError(error, 'dashboard.dispose.callback');
          failures.push(error);
        }
      }

      if (failures.length === 1) throw failures[0];
      if (failures.length > 1) throw new AggregateError(failures, 'Dashboard disposal failed.');
    })();

    try { await this._disposePromise; }
    finally { this._disposePromise = null; }
  }

  snapshot() {
    return {
      running: this.running,
      disposed: this.disposed,
      panels: Array.from(this.panels.keys()),
      intervalMs: this.options.intervalMs,
      lastError: errorSnapshot(this._lastError),
    };
  }

  _requestRender(where) {
    try {
      const operation = this.render();
      if (operation && typeof operation.then === 'function') {
        void operation.catch(() => {
          // render() records the failure; this catch prevents an unhandled rejection.
        });
      }
    } catch (error) {
      this._reportError(error, `dashboard.${where}`);
    }
  }

  _reportError(error, where) {
    this._lastError = error;
    try { this.session?.metrics?.recordError?.(error, where); } catch {}
    try { this.session?.emit?.('component:error', error, { component: 'dashboard', where }); } catch {}
  }

  async [Symbol.asyncDispose]() { await this.dispose(); }
}

export default Dashboard;
