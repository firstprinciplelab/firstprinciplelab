'use strict';

import { PipelineContext } from './pipeline/PipelineContext.js';
import { PipelineExecutor } from './pipeline/PipelineExecutor.js';
import { PipelinePlan } from './pipeline/PipelinePlan.js';
import { PipelineResolver } from './pipeline/PipelineResolver.js';
import { safeResolve } from './safe.js';

/**
 * Backward-compatible fluent pipeline backed by the canonical Support engine.
 * The mutable builder surface is preserved, while every execution snapshots its
 * state so concurrent calls cannot overwrite one another.
 */
export class Pipeline {
  constructor(container, options = {}) {
    this.container = container;
    this.passable = null;
    this.pipes = [];
    this.method = 'handle';
    this.options = { ...options };
    this._name = options.name || null;
    this._context = {};
    this._signal = options.signal || null;
    this._timeoutMs = options.timeoutMs ?? null;
    this._catch = null;
    this._finally = null;
  }

  send(passable) { this.passable = passable; return this; }
  through(pipes) { this.pipes = Array.isArray(pipes) ? pipes : pipes == null ? [] : [pipes]; return this; }
  pipe(...pipes) { this.pipes.push(...pipes.flat()); return this; }
  prepend(...pipes) { this.pipes.unshift(...pipes.flat()); return this; }
  append(...pipes) { return this.pipe(...pipes); }
  via(method) { this.method = String(method || 'handle'); return this; }
  named(name) { this._name = String(name || '') || null; return this; }
  withContext(values = {}) { Object.assign(this._context, values || {}); return this; }
  withSignal(signal) { this._signal = signal || null; return this; }
  timeout(ms) { this._timeoutMs = Math.max(0, Number(ms) || 0); return this; }
  when(condition, callback) { if ((typeof condition === 'function' ? condition(this) : condition) && typeof callback === 'function') callback(this); return this; }
  unless(condition, callback) { return this.when(typeof condition === 'function' ? !condition(this) : !condition, callback); }
  tap(callback) { if (typeof callback === 'function') callback(this); return this; }
  catch(callback) { this._catch = typeof callback === 'function' ? callback : null; return this; }
  finally(callback) { this._finally = typeof callback === 'function' ? callback : null; return this; }

  async then(destination) {
    const snapshot = this._snapshot(destination);
    let result;
    let failure = null;
    try {
      result = await snapshot.callable(snapshot.context);
      return result;
    } catch (error) {
      failure = error;
      if (snapshot.catchHandler) return await snapshot.catchHandler(error, snapshot.context);
      throw error;
    } finally {
      if (snapshot.finallyHandler) await snapshot.finallyHandler(result, failure, snapshot.context);
    }
  }

  async thenReturn() { return await this.then((passable) => passable); }

  compile(destination) {
    const snapshot = this._snapshot(destination);
    const callable = snapshot.callable;
    return async (passable = snapshot.context.passable, overrides = {}) => {
      const context = new PipelineContext({ ...snapshot.context, ...overrides, passable, legacyPassable: true });
      return await callable(context);
    };
  }

  plan(destination) {
    if (typeof destination !== 'function') throw new TypeError('Pipeline.plan(destination) requires a callable destination.');
    const { executor, descriptors, options } = this._engineSnapshot();
    const legacyDestination = (context) => destination(context.passable);
    Object.defineProperty(legacyDestination, 'name', { configurable: true, value: destination.name || 'destination' });
    return new PipelinePlan({
      name: options.name || 'anonymous',
      descriptors,
      destination: legacyDestination,
      executor,
      options: { ...options, wrapEmpty: true },
    });
  }

  explain(destination = () => undefined) { return this.plan(destination).explain(); }

  _snapshot(destination) {
    const { executor, descriptors, options } = this._engineSnapshot();
    const context = new PipelineContext({
      ...this._context,
      passable: this.passable,
      container: this.container,
      app: this.options.app || safeResolve(this.container, 'app', null),
      signal: this._signal,
      name: this._name,
      signature: 'passable',
      legacyPassable: true,
    }, { legacyPassable: true });
    const callable = executor.compile(descriptors, (ctx) => destination(ctx.passable), options);
    return { callable, context, catchHandler: this._catch, finallyHandler: this._finally };
  }

  _engineSnapshot() {
    const app = this.options.app || safeResolve(this.container, 'app', null);
    const manager = safeResolve(this.container, 'support.manager', null) || safeResolve(app, 'support.manager', null);
    const resolver = manager?.pipelineResolver || new PipelineResolver({
      app,
      container: this.container,
      maxMiddleware: this.options.maxDepth || 128,
      aliases: this.options.aliases,
    });
    const executor = manager?.pipelineExecutor || new PipelineExecutor({
      resolver,
      metrics: manager?.metrics,
      hooks: manager?.hooks,
      recorder: manager?.recorder,
      maxDepth: this.options.maxDepth || 128,
      timeoutMs: this._timeoutMs ?? this.options.timeoutMs ?? 0,
      unrefTimers: this.options.unrefTimers !== false,
    });
    const pipes = [...this.pipes];
    const descriptors = resolver.prepare(pipes, { method: this.method, signature: 'passable', protocol: this.options.protocol || null });
    const options = {
      ...this.options,
      app,
      container: this.container,
      method: this.method,
      signature: 'passable',
      legacyPassable: true,
      wrapObject: false,
      name: this._name || this.options.name || 'legacy-pipeline',
      timeoutMs: this._timeoutMs ?? this.options.timeoutMs,
      terminate: this.options.terminate === true,
    };
    return { resolver, executor, descriptors, options };
  }
}

export default Pipeline;
