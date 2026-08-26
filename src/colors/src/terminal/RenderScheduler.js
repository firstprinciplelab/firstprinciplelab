'use strict';

function immediate() {
  return new Promise((resolve) => setImmediate(resolve));
}

/**
 * Coalescing, budget-aware frame scheduler.
 *
 * A key owns at most one pending render function. Newer frames replace older
 * frames while preserving every caller's Promise. Long batches yield between
 * slices so dashboards cannot monopolize the event loop.
 */
export class RenderScheduler {
  constructor(options = {}) {
    this.fps = Number.isFinite(options.fps) ? Math.max(1, options.fps) : 30;
    this.frameMs = 1000 / this.fps;
    this.budgetMs = Math.max(1, Number(options.budgetMs ?? options.renderBudgetMs ?? 6));
    this.unref = options.unref !== false;
    this.metrics = options.metrics || null;
    this._tasks = new Map();
    this._timer = null;
    this._closed = false;
    this._lastFrame = 0;
    this._running = null;
  }

  request(key, render) {
    if (this._closed) return false;
    if (typeof render !== 'function') throw new TypeError('Render task must be a function.');
    const id = String(key || 'default');
    const existing = this._tasks.get(id);
    if (existing) {
      existing.render = render;
      this.metrics?.increment?.('frames_coalesced_total');
    } else {
      this._tasks.set(id, { render, waiters: [] });
    }
    this._schedule();
    return true;
  }

  schedule(key, render) {
    if (this._closed) return Promise.reject(this._closedError());
    if (typeof render !== 'function') return Promise.reject(new TypeError('Render task must be a function.'));
    const id = String(key || 'default');

    return new Promise((resolve, reject) => {
      const existing = this._tasks.get(id);
      if (existing) {
        existing.render = render;
        existing.waiters.push({ resolve, reject });
        this.metrics?.increment?.('frames_coalesced_total');
      } else {
        this._tasks.set(id, { render, waiters: [{ resolve, reject }] });
      }
      this._schedule();
    });
  }

  cancel(key, reason = new Error('Render task cancelled.')) {
    const id = String(key || 'default');
    const task = this._tasks.get(id);
    if (!task) return false;
    this._tasks.delete(id);
    for (const waiter of task.waiters) waiter.reject(reason);
    return true;
  }

  async flush() {
    while (this._running || (!this._closed && this._tasks.size)) {
      if (this._running) await this._running;
      else await this._runFrame();
    }
  }

  close(reason = this._closedError()) {
    if (this._closed) return;
    this._closed = true;
    if (this._timer) clearTimeout(this._timer);
    this._timer = null;
    for (const task of this._tasks.values()) {
      for (const waiter of task.waiters) waiter.reject(reason);
    }
    this._tasks.clear();
  }

  async shutdown(reason = this._closedError()) {
    this.close(reason);
    const running = this._running;
    if (running) await running;
  }

  snapshot() {
    return {
      closed: this._closed,
      pending: this._tasks.size,
      running: Boolean(this._running),
      fps: this.fps,
      budgetMs: this.budgetMs,
    };
  }

  _schedule() {
    if (this._timer || this._closed) return;
    const delay = Math.max(0, this.frameMs - (performance.now() - this._lastFrame));
    this._timer = setTimeout(() => {
      this._timer = null;
      void this._runFrame();
    }, delay);
    // A scheduled task with Promise waiters must keep the process alive long
    // enough to settle those Promises. Fire-and-forget animation frames may be
    // unref'ed so they never become the reason a process cannot exit.
    const hasWaiters = Array.from(this._tasks.values()).some((task) => task.waiters.length > 0);
    if (this.unref && !hasWaiters) this._timer.unref?.();
  }

  async _runFrame() {
    if (this._closed) return;
    if (this._running) return this._running;
    if (this._timer) clearTimeout(this._timer);
    this._timer = null;

    this._running = (async () => {
      const tasks = Array.from(this._tasks.entries());
      this._tasks.clear();
      this._lastFrame = performance.now();
      let sliceStarted = performance.now();

      for (const [key, task] of tasks) {
        if (this._closed) {
          const error = this._closedError();
          for (const waiter of task.waiters) waiter.reject(error);
          continue;
        }
        const stop = this.metrics?.timer?.('frame_duration_ms', { key });
        try {
          const result = await task.render();
          for (const waiter of task.waiters) waiter.resolve(result);
          this.metrics?.increment?.('frames_rendered_total', 1, { key });
        } catch (error) {
          for (const waiter of task.waiters) waiter.reject(error);
          this.metrics?.recordError?.(error, 'scheduler.render');
        } finally {
          stop?.();
        }

        if (performance.now() - sliceStarted >= this.budgetMs) {
          this.metrics?.increment?.('render_budget_yields_total');
          await immediate();
          sliceStarted = performance.now();
        }
      }
    })();

    try {
      await this._running;
    } finally {
      this._running = null;
      if (this._tasks.size && !this._closed) this._schedule();
    }
  }

  _closedError() {
    const error = new Error('RenderScheduler is closed.');
    error.code = 'COLORS_RENDER_SCHEDULER_CLOSED';
    return error;
  }
}

export default RenderScheduler;
