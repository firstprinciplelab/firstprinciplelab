'use strict';

import { EventEmitter } from 'node:events';

const RUNTIME_IDS = new WeakMap();
let RUNTIME_SEQUENCE = 0;

/**
 * Coordinates the compiled RawNode WebSocket route graph with the exact
 * provider-owned WebSocket engine selected by WebSocketServiceProvider and
 * reused by UnifiedServerServiceProvider.
 *
 * The coordinator is intentionally transport-passive: it never constructs,
 * starts, attaches to HTTP, or closes a WebSocket engine. It observes the
 * side-effect-free WebSocketRuntimeManager and installs route handlers only on
 * engines published by that manager.
 */
export class WebSocketRouteRuntimeCoordinator extends EventEmitter {
  constructor(options = {}) {
    super();

    this.manager = options.manager || null;
    this.router = options.router || null;
    this.required = options.required === true;
    this.attachTimeoutMs = boundedInteger(
      options.attachTimeoutMs,
      15_000,
      1,
      600_000,
    );
    this.historyLimit = boundedInteger(
      options.historyLimit,
      32,
      1,
      1_024,
    );
    this.logger = options.logger || null;
    this.onAttached = typeof options.onAttached === 'function'
      ? options.onAttached
      : null;
    this.onDetached = typeof options.onDetached === 'function'
      ? options.onDetached
      : null;

    this.state = 'idle';
    this.startedAt = 0;
    this.activatedAt = 0;
    this.attachedAt = 0;
    this.closedAt = 0;
    this.generation = 0;
    this.attempts = 0;
    this.replacements = 0;
    this.idempotentHits = 0;
    this.failures = 0;

    this.activeRuntime = null;
    this.activeRuntimeIdentity = null;
    this.pendingRuntime = null;
    this.pendingMetadata = null;
    this.lastError = null;
    this.history = [];

    this._active = false;
    this._closed = false;
    this._listeners = [];
    this._attachPromise = null;
    this._attachRuntime = null;
    this._sequence = 0;

    this.setMaxListeners(0);
  }

  start(options = {}) {
    if (this._closed) {
      throw coordinatorError(
        'WS_ROUTE_RUNTIME_COORDINATOR_CLOSED',
        'WebSocket route runtime coordinator is closed.',
      );
    }

    if (!this.startedAt) this.startedAt = Date.now();
    if (this.state === 'idle') this._setState('standby');
    this._observeManager();

    const existing = this.peekManagerRuntime();
    if (existing) {
      this._observeRuntime(existing, {
        source: 'manager:existing',
        managerGeneration: managerGeneration(this.manager),
      });
    }

    if (options.activate === true) this.activate();
    return this;
  }

  activate() {
    if (this._closed) return Promise.reject(coordinatorError(
      'WS_ROUTE_RUNTIME_COORDINATOR_CLOSED',
      'WebSocket route runtime coordinator is closed.',
    ));

    this._active = true;
    this.activatedAt ||= Date.now();

    const runtime = this.pendingRuntime || this.peekManagerRuntime();
    const metadata = this.pendingMetadata || {
      source: 'activate:manager-peek',
      managerGeneration: managerGeneration(this.manager),
    };

    if (!runtime) {
      this._setState('standby');
      return Promise.resolve(this);
    }

    return this.ensureAttached(runtime, metadata).then(() => this);
  }

  suspend() {
    this._active = false;
    if (!this._closed) this._setState('standby');
    return this;
  }

  setRouter(router, options = {}) {
    if (!router || typeof router.attach !== 'function') {
      throw new TypeError('WebSocket route runtime coordinator requires a WsRouter-compatible router.');
    }

    if (router === this.router) return this;

    const previous = this.router;
    this.router = router;

    if (options.detachPrevious !== false && previous?.attached) {
      try { previous.detach?.(); } catch {}
    }

    if (this._active && this.activeRuntime) {
      this.pendingRuntime = this.activeRuntime;
      this.pendingMetadata = {
        source: 'router:replacement',
        managerGeneration: managerGeneration(this.manager),
      };
      this.activeRuntime = null;
      this.activeRuntimeIdentity = null;
      this._setState('standby');
    }

    return this;
  }

  peekManagerRuntime() {
    const manager = this.manager;
    if (!manager) return null;

    for (const method of ['peekEngine', 'currentEngine', 'peekRuntime']) {
      if (typeof manager[method] !== 'function') continue;
      try {
        const value = manager[method]();
        if (value) return value;
      } catch {}
    }

    return manager._engine || null;
  }

  ensureAttached(runtime, metadata = {}) {
    if (this._closed) {
      return Promise.reject(coordinatorError(
        'WS_ROUTE_RUNTIME_COORDINATOR_CLOSED',
        'WebSocket route runtime coordinator is closed.',
      ));
    }

    if (!runtime) {
      return Promise.reject(coordinatorError(
        'WS_ROUTE_RUNTIME_REQUIRED',
        'A provider-owned WebSocket runtime is required for route attachment.',
      ));
    }

    if (!this.router || typeof this.router.attach !== 'function') {
      return Promise.reject(coordinatorError(
        'WS_ROUTE_ROUTER_UNAVAILABLE',
        'The compiled WsRouter is unavailable.',
      ));
    }

    const identity = runtimeIdentity(runtime);

    if (
      this.activeRuntime === runtime
      && this.router.attached === true
      && this.router.runtime === runtime
    ) {
      this.idempotentHits++;
      this.pendingRuntime = null;
      this.pendingMetadata = null;
      this._setState('attached');
      return Promise.resolve(this._attachmentResult(runtime, metadata, true));
    }

    if (this._attachPromise && this._attachRuntime === runtime) {
      this.idempotentHits++;
      return this._attachPromise;
    }

    const sequence = ++this._sequence;
    this.attempts++;
    this._attachRuntime = runtime;
    this._setState('attaching');

    let tracked;
    tracked = withTimeout(
      Promise.resolve().then(() => {
        const previousRuntime = this.activeRuntime;
        const previousIdentity = this.activeRuntimeIdentity;

        this.router.attach(runtime, {
          reason: metadata.reason || metadata.source || 'runtime-coordinator',
          runtimeGeneration: metadata.managerGeneration || null,
          transactional: true,
        });

        if (
          this.router.attached !== true
          || this.router.runtime !== runtime
        ) {
          throw coordinatorError(
            'WS_ROUTE_RUNTIME_ATTACH_INCOMPLETE',
            'WsRouter did not commit the provider-owned WebSocket runtime.',
            {
              expectedRuntimeIdentity: identity,
              actualRuntimeIdentity: runtimeIdentity(this.router.runtime),
            },
          );
        }

        if (sequence !== this._sequence || this._closed) {
          if (this.router.runtime === runtime) {
            try { this.router.detach(runtime); } catch {}
          }
          throw coordinatorError(
            'WS_ROUTE_RUNTIME_ATTACH_STALE',
            'A stale WebSocket route attachment completed after a newer lifecycle generation.',
            { runtimeIdentity: identity, sequence },
          );
        }

        this.activeRuntime = runtime;
        this.activeRuntimeIdentity = identity;
        this.pendingRuntime = null;
        this.pendingMetadata = null;
        this.generation++;
        this.attachedAt = Date.now();
        this.lastError = null;
        if (previousRuntime && previousRuntime !== runtime) this.replacements++;
        this._setState('attached');

        const result = this._attachmentResult(runtime, {
          ...metadata,
          previousRuntimeIdentity: previousIdentity,
        });
        this._record('attached', result);

        try {
          this.onAttached?.(runtime, result);
        } catch (error) {
          this._log('warn', 'WebSocket route onAttached callback failed.', error);
        }

        this.emit('attached', result);
        if (previousRuntime && previousRuntime !== runtime) {
          this.emit('replaced', result);
        }
        return result;
      }),
      this.attachTimeoutMs,
      'WS_ROUTE_RUNTIME_ATTACH_TIMEOUT',
      `WebSocket route attachment exceeded ${this.attachTimeoutMs}ms.`,
    ).catch((error) => {
      this.failures++;
      this.lastError = compactError(error);
      this._setState(this.activeRuntime ? 'attached' : 'failed');
      const failure = {
        at: Date.now(),
        runtimeIdentity: identity,
        metadata: safeMetadata(metadata),
        error: this.lastError,
      };
      this._record('failed', failure);
      this.emit('attachFailed', failure);
      throw error;
    }).finally(() => {
      if (this._attachPromise === tracked) {
        this._attachPromise = null;
        this._attachRuntime = null;
      }
    });

    this._attachPromise = tracked;
    return tracked;
  }

  waitUntilAttached(options = {}) {
    const runtime = options.runtime || null;
    const timeoutMs = boundedInteger(
      options.timeoutMs,
      this.attachTimeoutMs,
      1,
      600_000,
    );

    if (this.isAttachedTo(runtime)) {
      return Promise.resolve(this.health());
    }

    return new Promise((resolve, reject) => {
      let timer = null;

      const cleanup = () => {
        if (timer) clearTimeout(timer);
        this.off('attached', onAttached);
        this.off('attachFailed', onFailed);
        this.off('closed', onClosed);
      };

      const onAttached = () => {
        if (!this.isAttachedTo(runtime)) return;
        cleanup();
        resolve(this.health());
      };

      const onFailed = (failure) => {
        cleanup();
        reject(coordinatorError(
          failure?.error?.code || 'WS_ROUTE_RUNTIME_ATTACH_FAILED',
          failure?.error?.message || 'WebSocket route attachment failed.',
          failure,
        ));
      };

      const onClosed = () => {
        cleanup();
        reject(coordinatorError(
          'WS_ROUTE_RUNTIME_COORDINATOR_CLOSED',
          'WebSocket route runtime coordinator closed before attachment completed.',
        ));
      };

      this.on('attached', onAttached);
      this.on('attachFailed', onFailed);
      this.on('closed', onClosed);

      timer = setTimeout(() => {
        cleanup();
        reject(coordinatorError(
          'WS_ROUTE_RUNTIME_WAIT_TIMEOUT',
          `WebSocket route runtime did not attach within ${timeoutMs}ms.`,
          this.health(),
        ));
      }, timeoutMs);
      timer.unref?.();
    });
  }

  isAttachedTo(runtime = null) {
    if (this.state !== 'attached') return false;
    if (!this.activeRuntime || this.router?.attached !== true) return false;
    if (this.router.runtime !== this.activeRuntime) return false;
    return runtime ? runtime === this.activeRuntime : true;
  }

  identityMatches(runtime) {
    return !!runtime && this.isAttachedTo(runtime);
  }

  health() {
    const managerRuntime = this.peekManagerRuntime();
    const routerHealth = this.router?.health?.() || null;
    const attached = this.isAttachedTo();
    const standby = !attached && !this._closed && (
      this.state === 'standby'
      || this.state === 'idle'
      || this.state === 'attaching'
    );

    return {
      ok: attached || (!this.required && standby),
      ready: attached,
      live: !this._closed,
      state: this.state,
      required: this.required,
      active: this._active,
      attached,
      standby,
      pending: this.state === 'attaching',
      generation: this.generation,
      attempts: this.attempts,
      replacements: this.replacements,
      idempotentHits: this.idempotentHits,
      failures: this.failures,
      runtimeIdentity: this.activeRuntimeIdentity,
      managerRuntimeIdentity: runtimeIdentity(managerRuntime),
      routerRuntimeIdentity: runtimeIdentity(this.router?.runtime),
      managerIdentityMatches: !!managerRuntime && managerRuntime === this.activeRuntime,
      routerIdentityMatches: !!this.activeRuntime && this.router?.runtime === this.activeRuntime,
      startedAt: this.startedAt || null,
      activatedAt: this.activatedAt || null,
      attachedAt: this.attachedAt || null,
      closedAt: this.closedAt || null,
      lastError: this.lastError,
      router: routerHealth,
    };
  }

  snapshot() {
    return {
      ...this.health(),
      pendingRuntimeIdentity: runtimeIdentity(this.pendingRuntime),
      pendingMetadata: safeMetadata(this.pendingMetadata),
      history: this.history.slice(),
    };
  }

  close(options = {}) {
    if (this._closed) return Promise.resolve(this);

    this._closed = true;
    this._active = false;
    this._sequence++;
    this._removeManagerListeners();

    const runtime = this.activeRuntime;
    if (options.detach !== false && runtime && this.router?.attached) {
      try { this.router.detach(runtime); } catch {}
    }

    this.activeRuntime = null;
    this.activeRuntimeIdentity = null;
    this.pendingRuntime = null;
    this.pendingMetadata = null;
    this.closedAt = Date.now();
    this._setState('closed');

    try { this.onDetached?.(runtime, { reason: options.reason || 'coordinator-close' }); }
    catch {}

    this.emit('closed', { at: this.closedAt, reason: options.reason || 'close' });
    this.removeAllListeners();
    return Promise.resolve(this);
  }

  _observeManager() {
    if (!this.manager || this._listeners.length) return;
    if (typeof this.manager.on !== 'function') return;

    const on = (event, listener) => {
      this.manager.on(event, listener);
      this._listeners.push([event, listener]);
    };

    const created = (runtime, metadata = {}) => {
      this._observeRuntime(runtime, {
        ...metadata,
        source: metadata.source || 'manager:created',
      });
    };

    const replaced = (runtime, metadata = {}) => {
      this._observeRuntime(runtime, {
        ...metadata,
        source: metadata.source || 'manager:replaced',
      });
    };

    const closed = () => {
      if (!this._closed) {
        this.pendingRuntime = null;
        this.pendingMetadata = null;
        if (this.activeRuntime) {
          try { this.router?.detach?.(this.activeRuntime); } catch {}
        }
        this.activeRuntime = null;
        this.activeRuntimeIdentity = null;
        this._setState('standby');
        this.emit('runtimeClosed', { at: Date.now() });
      }
    };

    on('created', created);
    on('replaced', replaced);
    on('engine:replaced', replaced);
    on('closed', closed);
    on('close', closed);
  }

  _observeRuntime(runtime, metadata = {}) {
    if (!runtime || this._closed) return;
    this.pendingRuntime = runtime;
    this.pendingMetadata = safeMetadata(metadata);
    this.emit('runtimeObserved', {
      runtimeIdentity: runtimeIdentity(runtime),
      metadata: this.pendingMetadata,
      active: this._active,
    });

    if (!this._active) {
      this._setState('standby');
      return;
    }

    void this.ensureAttached(runtime, metadata).catch((error) => {
      this._log('error', 'WebSocket route runtime attachment failed.', error);
    });
  }

  _removeManagerListeners() {
    if (!this.manager) return;
    for (const [event, listener] of this._listeners.splice(0)) {
      try { this.manager.off?.(event, listener); } catch {}
    }
  }

  _attachmentResult(runtime, metadata = {}, idempotent = false) {
    return {
      ok: true,
      attached: true,
      idempotent,
      generation: this.generation,
      runtimeIdentity: runtimeIdentity(runtime),
      managerGeneration: metadata.managerGeneration || managerGeneration(this.manager),
      routeGeneration: this.router?.attachmentGeneration || null,
      routes: this.router?.routes?.length || this.router?.health?.().routes || 0,
      metadata: safeMetadata(metadata),
      at: Date.now(),
    };
  }

  _record(type, value) {
    this.history.push({ type, ...value });
    if (this.history.length > this.historyLimit) {
      this.history.splice(0, this.history.length - this.historyLimit);
    }
  }

  _setState(state) {
    if (this.state === state) return;
    const previous = this.state;
    this.state = state;
    this.emit('state', { previous, state, at: Date.now() });
  }

  _log(level, message, error = null) {
    const logger = this.logger;
    try {
      logger?.[level]?.(
        `[WebSocketRouteRuntimeCoordinator] ${message}`,
        error ? compactError(error) : undefined,
      );
    } catch {}
  }
}

export function runtimeIdentity(runtime) {
  if (!runtime || (typeof runtime !== 'object' && typeof runtime !== 'function')) {
    return null;
  }

  for (const value of [
    runtime.runtimeId,
    runtime.id,
    runtime.nodeId,
    runtime.io?.runtimeId,
    runtime.io?.id,
  ]) {
    if (value != null && String(value).trim()) return String(value);
  }

  let identity = RUNTIME_IDS.get(runtime);
  if (!identity) {
    identity = `ws-runtime:${++RUNTIME_SEQUENCE}`;
    RUNTIME_IDS.set(runtime, identity);
  }
  return identity;
}

function managerGeneration(manager) {
  if (!manager) return null;
  try {
    if (typeof manager.engineGeneration === 'function') {
      return manager.engineGeneration();
    }
  } catch {}
  return Number.isSafeInteger(manager._engineGeneration)
    ? manager._engineGeneration
    : null;
}

function safeMetadata(value) {
  if (!value || typeof value !== 'object') return {};
  const output = {};
  for (const [key, entry] of Object.entries(value)) {
    if (entry == null || ['string', 'number', 'boolean'].includes(typeof entry)) {
      output[key] = entry;
    }
  }
  return output;
}

function compactError(error) {
  if (!error) return null;
  return {
    name: error.name || 'Error',
    code: error.code || null,
    message: error.message || String(error),
    details: error.details || null,
  };
}

function coordinatorError(code, message, details = null) {
  return Object.assign(new Error(message), {
    name: 'WebSocketRouteRuntimeError',
    code,
    details,
  });
}

function boundedInteger(value, fallback, minimum, maximum) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= minimum && number <= maximum
    ? number
    : fallback;
}

function withTimeout(promise, timeoutMs, code, message) {
  if (!timeoutMs) return promise;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(coordinatorError(code, message, { timeoutMs }));
    }, timeoutMs);
    timer.unref?.();

    Promise.resolve(promise).then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

export default WebSocketRouteRuntimeCoordinator;
