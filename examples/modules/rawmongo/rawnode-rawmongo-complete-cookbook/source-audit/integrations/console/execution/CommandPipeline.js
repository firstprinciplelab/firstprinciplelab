'use strict';

import {
  CommandLockError,
  CommandPolicyError,
  CommandUnavailableError,
} from '../errors/ConsoleError.js';
import { LocalMutex } from './LocalMutex.js';
import { parseDurationMs } from '../support/duration.js';

/** Koa-style asynchronous command middleware pipeline with single-next safety. */
export class CommandPipeline {
  constructor(options = {}) {
    this.container = options.container || null;
    this.maxDepth = Math.max(1, Number(options.maxDepth) || 64);
  }

  compile(middleware = [], destination) {
    if (typeof destination !== 'function') throw new TypeError('Console pipeline destination must be a function.');
    const stack = [...(middleware || [])].filter(Boolean);
    if (stack.length > this.maxDepth) throw new RangeError(`Console middleware depth exceeds ${this.maxDepth}.`);

    return async (context) => {
      let current = -1;
      const dispatch = async (index) => {
        context.throwIfAborted?.();
        if (index <= current) throw new Error('Console middleware called next() more than once.');
        current = index;
        if (index >= stack.length) return await destination(context);
        const original = stack[index];
        const resolved = await this.resolve(original, context);
        const next = () => dispatch(index + 1);
        if (typeof resolved === 'function') return await resolved(context, next);
        if (typeof resolved?.handle === 'function') return await resolved.handle(context, next);
        throw new TypeError(`Invalid console middleware [${describe(original)}].`);
      };
      return await dispatch(0);
    };
  }

  async resolve(value, context) {
    if (typeof value !== 'string') {
      if (typeof value === 'function' && isClass(value)) return new value(context.app);
      return value;
    }
    const container = context.container || this.container;
    const application = context.app || context.application;
    let lastError = null;
    for (const key of [value, `console.middleware.${value}`, `middleware.${value}`]) {
      try {
        if (typeof application?.resolveAsync === 'function') {
          const result = await application.resolveAsync(key, { signal: context.signal });
          if (result != null) return result;
        }
        if (typeof container?.resolveAsync === 'function') {
          const result = await container.resolveAsync(key, { signal: context.signal });
          if (result != null) return result;
        }
        const result = application?.resolve?.(key) ?? container?.resolve?.(key);
        if (result != null) return result;
      } catch (error) { lastError = error; }
    }
    throw new CommandUnavailableError(context.command || value, {
      middleware: value,
      cause: lastError?.message || null,
    });
  }
}

export function environmentPolicyMiddleware(allowed = []) {
  const environments = new Set((Array.isArray(allowed) ? allowed : [allowed])
    .map((value) => String(value).trim().toLowerCase()).filter(Boolean));
  return async (context, next) => {
    const current = String(context.environment || '').toLowerCase();
    if (environments.size && !environments.has(current)) {
      throw new CommandPolicyError(
        `Command [${context.command}] is not allowed in environment [${current}].`,
        { command: context.command, environment: current, allowed: [...environments] },
      );
    }
    return await next();
  };
}

export function requiredServicesMiddleware(required = [], optional = []) {
  const mandatory = [...new Set((Array.isArray(required) ? required : [required]).filter(Boolean).map(String))];
  const optionalServices = [...new Set((Array.isArray(optional) ? optional : [optional]).filter(Boolean).map(String))];
  return async (context, next) => {
    const missing = [];
    const resolved = Object.create(null);

    for (const key of mandatory) {
      context.throwIfAborted?.();
      try {
        const value = await resolveService(context, key);
        if (value == null) missing.push(key);
        else resolved[key] = value;
      } catch (error) {
        missing.push(key);
        context.flightRecorder?.record?.('console:service:unavailable', {
          command: context.command,
          service: key,
          message: error?.message || String(error),
        });
      }
    }

    for (const key of optionalServices) {
      context.throwIfAborted?.();
      try {
        const value = await resolveService(context, key);
        if (value != null) resolved[key] = value;
      } catch (error) {
        context.flightRecorder?.record?.('console:service:optional-unavailable', {
          command: context.command,
          service: key,
          message: error?.message || String(error),
        });
      }
    }

    if (missing.length) {
      throw new CommandUnavailableError(context.command, { missingServices: missing });
    }
    context.services = Object.freeze(resolved);
    return await next();
  };
}

export function confirmationMiddleware(options = {}) {
  return async (context, next) => {
    if (context.input?.option?.('force', false)
      || context.input?.option?.('yes', false)
      || context.io?.assumeYes) return await next();

    if (context.io?.noInteraction || !context.io?.input?.isTTY) {
      throw new CommandPolicyError(
        `Command [${context.command}] requires explicit confirmation. Re-run with --force or --yes.`,
        { command: context.command, destructive: true },
      );
    }
    const approved = await context.io.confirm(
      options.question || `Run destructive command [${context.command}]?`,
      options.defaultValue === true,
      { signal: context.signal },
    );
    if (!approved) {
      throw new CommandPolicyError(`Command [${context.command}] was not confirmed.`, {
        command: context.command,
        destructive: true,
      });
    }
    return await next();
  };
}

export function lockMiddleware(options = {}) {
  return async (context, next) => {
    const key = String(options.name || options.key || `rawnode:console:${context.command}`);
    const waitMs = parseDurationMs(options.wait ?? options.timeoutMs, 250);
    const ttl = options.ttl || '30s';
    const distributed = await resolveDistributedLock(context, key, ttl, options);
    if (distributed) {
      try {
        if (typeof distributed.run === 'function') {
          return await distributed.run(() => next(), { wait: waitMs, signal: context.signal, assertOwned: true });
        }
        if (typeof distributed.block === 'function') {
          return await distributed.block(waitMs, () => next(), { signal: context.signal, assertOwned: true });
        }
        if (typeof distributed.acquire === 'function') {
          const acquired = await distributed.acquire();
          if (!acquired) throw new CommandLockError(context.command, key);
          try { return await next(); }
          finally { await distributed.release?.(); }
        }
      } catch (cause) {
        if (cause instanceof CommandLockError) throw cause;
        throw new CommandLockError(context.command, key, cause);
      }
    }
    if (options.distributed === true) {
      throw new CommandLockError(context.command, key, new Error('Distributed cache lock service is unavailable.'));
    }
    const lease = await LocalMutex.acquire(key, {
      timeoutMs: waitMs,
      signal: context.signal,
      command: context.command,
    });
    try { return await next(); }
    finally { lease.release(); }
  };
}

async function resolveDistributedLock(context, key, ttl, options) {
  for (const serviceKey of ['cache', 'cache.manager', 'redis.cache']) {
    let service = null;
    try { service = await resolveService(context, serviceKey); } catch {}
    if (!service) continue;
    try {
      if (typeof service.lock === 'function') return service.lock(key, ttl, { signal: context.signal, ...options });
      if (typeof service.createLock === 'function') return service.createLock(key, ttl, { signal: context.signal, ...options });
    } catch {}
  }
  return null;
}
function hasBinding(context, key) {
  for (const target of [context.app, context.application, context.container]) {
    try { if (typeof target?.has === 'function' && target.has(key)) return true; } catch {}
    try { if (typeof target?.bound === 'function' && target.bound(key)) return true; } catch {}
  }
  return false;
}
async function resolveService(context, key) {
  for (const target of [context.app, context.application, context.container]) {
    if (!target) continue;
    if (typeof target.resolveAsync === 'function') return await target.resolveAsync(key, { signal: context.signal });
    if (typeof target.resolve === 'function') return await target.resolve(key);
  }
  return null;
}
function isClass(value) {
  return typeof value === 'function'
    && (/^class\s/.test(Function.prototype.toString.call(value)) || typeof value.prototype?.handle === 'function');
}
function describe(value) { return typeof value === 'string' ? value : value?.name || value?.constructor?.name || 'anonymous'; }

export default CommandPipeline;
