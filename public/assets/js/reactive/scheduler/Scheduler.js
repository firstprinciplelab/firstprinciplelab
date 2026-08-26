
'use strict';

import { EventBus } from '../internal/EventBus.js';
import { byteLength, createId, deferred, now, throwIfAborted } from '../internal/utils.js';

export const SchedulerLane = Object.freeze({
  IMMEDIATE: 'immediate', USER_BLOCKING: 'user-blocking', RENDER: 'render', NORMAL: 'normal', FRAME: 'frame', IDLE: 'idle', BACKGROUND: 'background',
});

const ORDER = [SchedulerLane.IMMEDIATE, SchedulerLane.USER_BLOCKING, SchedulerLane.RENDER, SchedulerLane.NORMAL, SchedulerLane.FRAME, SchedulerLane.IDLE, SchedulerLane.BACKGROUND];
const DEFAULTS = Object.freeze({
  budgetMs: 6, maxTasksPerSlice: 256, maxQueuedTasks: 20_000, maxQueuedBytes: 32 * 1024 * 1024,
  overflow: 'reject', agingMs: 100, idleTimeoutMs: 100,
});

export class SchedulerTask {
  constructor(scheduler, fn, options) {
    this.scheduler = scheduler;
    this.id = options.id || createId('task');
    this.key = options.key || null;
    this.owner = options.owner || null;
    this.lane = options.lane || SchedulerLane.NORMAL;
    this.fn = fn;
    this.signal = options.signal || null;
    this.size = Math.max(1, Number(options.size) || byteLength(options.payload) || 1);
    this.createdAt = now();
    this.state = 'queued';
    this.deferred = deferred();
    this.promise = this.deferred.promise;
    this.promise.catch(() => {});
  }
  cancel(reason = new Error('Scheduled task cancelled.')) { return this.scheduler.cancel(this, reason); }
}

export class Scheduler extends EventBus {
  constructor(options = {}) {
    super({ maxListeners: options.maxListeners || 200, errorHandler: options.errorHandler });
    this.options = { ...DEFAULTS, ...options };
    this.queues = new Map(ORDER.map((lane) => [lane, new Map()]));
    this.keyed = new Map();
    this.ownerTasks = new Map();
    this.queuedTasks = 0;
    this.queuedBytes = 0;
    this.running = false;
    this.scheduled = false;
    this.closed = false;
    this.stats = { scheduled: 0, executed: 0, cancelled: 0, rejected: 0, failed: 0, yielded: 0, maxDepth: 0 };
  }

  schedule(fn, options = {}) {
    if (this.closed) throw new Error('Scheduler is closed.');
    if (typeof fn !== 'function') throw new TypeError('Scheduled task must be a function.');
    if (options.signal?.aborted) throw options.signal.reason || new Error('Task signal is already aborted.');
    if (options.key && this.keyed.has(options.key)) return this.keyed.get(options.key);
    const task = new SchedulerTask(this, fn, options);
    if (!this._admit(task)) return task;
    this.queues.get(task.lane)?.set(task.id, task) || this.queues.get(SchedulerLane.NORMAL).set(task.id, task);
    if (task.key) this.keyed.set(task.key, task);
    if (task.owner) {
      let set = this.ownerTasks.get(task.owner);
      if (!set) this.ownerTasks.set(task.owner, set = new Set());
      set.add(task);
    }
    if (task.signal) task.signal.addEventListener('abort', () => this.cancel(task, task.signal.reason), { once: true });
    this.queuedTasks++; this.queuedBytes += task.size; this.stats.scheduled++;
    this.stats.maxDepth = Math.max(this.stats.maxDepth, this.queuedTasks);
    this.emit('scheduled', task);
    if (task.lane === SchedulerLane.IMMEDIATE && !this.running) void this.flush({ lanes: [SchedulerLane.IMMEDIATE] });
    else this._requestFlush();
    return task;
  }

  _admit(task) {
    const over = this.queuedTasks + 1 > this.options.maxQueuedTasks || this.queuedBytes + task.size > this.options.maxQueuedBytes;
    if (!over) return true;
    if (this.options.overflow === 'drop-oldest') {
      const oldest = this._oldest();
      if (oldest) this.cancel(oldest, new Error('Dropped by scheduler overflow policy.'));
      return this.queuedTasks + 1 <= this.options.maxQueuedTasks && this.queuedBytes + task.size <= this.options.maxQueuedBytes;
    }
    this.stats.rejected++;
    task.state = 'rejected';
    task.deferred.reject(new Error('Scheduler queue capacity exceeded.'));
    if (this.options.overflow === 'throw') throw new Error('Scheduler queue capacity exceeded.');
    return false;
  }

  _oldest() {
    let candidate = null;
    for (const queue of this.queues.values()) for (const task of queue.values()) if (!candidate || task.createdAt < candidate.createdAt) candidate = task;
    return candidate;
  }

  _requestFlush() {
    if (this.scheduled || this.running || this.closed) return;
    this.scheduled = true;
    queueMicrotask(() => { this.scheduled = false; void this.flush(); });
  }

  _take(lanes = ORDER) {
    for (const lane of lanes) {
      const queue = this.queues.get(lane);
      const iterator = queue?.values().next();
      if (iterator && !iterator.done) { queue.delete(iterator.value.id); return iterator.value; }
    }
    return null;
  }

  _removeAccounting(task) {
    this.queuedTasks = Math.max(0, this.queuedTasks - 1);
    this.queuedBytes = Math.max(0, this.queuedBytes - task.size);
    if (task.key) this.keyed.delete(task.key);
    if (task.owner) {
      const set = this.ownerTasks.get(task.owner); set?.delete(task); if (!set?.size) this.ownerTasks.delete(task.owner);
    }
  }

  async flush({ lanes = ORDER, budgetMs = this.options.budgetMs, maxTasks = this.options.maxTasksPerSlice } = {}) {
    if (this.running || this.closed) return;
    this.running = true;
    const started = now();
    let count = 0;
    try {
      while (count < maxTasks && now() - started < budgetMs) {
        const task = this._take(lanes);
        if (!task) break;
        this._removeAccounting(task);
        if (task.signal?.aborted || task.state === 'cancelled') { this.cancel(task, task.signal?.reason); continue; }
        task.state = 'running';
        try {
          throwIfAborted(task.signal);
          const result = await task.fn({ signal: task.signal, scheduler: this, task });
          task.state = 'fulfilled'; task.deferred.resolve(result); this.stats.executed++; this.emit('executed', task, result);
        } catch (error) {
          task.state = 'rejected'; task.deferred.reject(error); this.stats.failed++; this.emit('taskError', error, task);
        }
        count++;
      }
    } finally {
      this.running = false;
    }
    if (this.queuedTasks) { this.stats.yielded++; this._yield(); }
    else this.emit('idle', this.snapshot());
  }

  _yield() {
    const hasFrame = this.queues.get(SchedulerLane.FRAME).size;
    const hasIdle = this.queues.get(SchedulerLane.IDLE).size || this.queues.get(SchedulerLane.BACKGROUND).size;
    if (hasFrame && typeof requestAnimationFrame === 'function') requestAnimationFrame(() => this._requestFlush());
    else if (hasIdle && typeof requestIdleCallback === 'function') requestIdleCallback(() => this._requestFlush(), { timeout: this.options.idleTimeoutMs });
    else setTimeout(() => this._requestFlush(), 0);
  }

  cancel(taskOrId, reason = new Error('Scheduled task cancelled.')) {
    const task = typeof taskOrId === 'object' ? taskOrId : this.find(taskOrId);
    if (!task || ['fulfilled', 'rejected', 'cancelled'].includes(task.state)) return false;
    this.queues.get(task.lane)?.delete(task.id);
    if (task.state === 'queued') this._removeAccounting(task);
    task.state = 'cancelled'; task.deferred.reject(reason); this.stats.cancelled++; this.emit('cancelled', task, reason); return true;
  }

  cancelOwner(owner, reason) { const tasks = [...(this.ownerTasks.get(owner) || [])]; for (const task of tasks) this.cancel(task, reason); return tasks.length; }
  find(id) { for (const queue of this.queues.values()) if (queue.has(id)) return queue.get(id); return null; }

  async flushAll() { while (this.queuedTasks && !this.closed) await this.flush({ budgetMs: Infinity, maxTasks: Infinity }); }
  snapshot() { return { closed: this.closed, running: this.running, queuedTasks: this.queuedTasks, queuedBytes: this.queuedBytes, lanes: Object.fromEntries([...this.queues].map(([k, v]) => [k, v.size])), stats: { ...this.stats } }; }

  async close(reason = new Error('Scheduler closed.')) {
    if (this.closed) return;
    this.closed = true;
    for (const queue of this.queues.values()) for (const task of [...queue.values()]) this.cancel(task, reason);
    this.queues.forEach((queue) => queue.clear());
    super.close();
  }
}

export default Scheduler;
