'use strict';

import {
  PipelineAbortedError,
  PipelineContractError,
  PipelineExecutionError,
  PipelineNextError,
  PipelineTimeoutError,
} from '../errors/SupportError.js';
import { now, safeError } from '../safe.js';
import { createPipelineContext } from './PipelineContext.js';
import { PipelineResolver } from './PipelineResolver.js';

export class PipelineExecutor {
  constructor(options = {}) {
    this.resolver = options.resolver || new PipelineResolver(options);
    this.metrics = options.metrics || null;
    this.hooks = options.hooks || null;
    this.recorder = options.recorder || null;
    this.maxDepth = Math.max(1, Number(options.maxDepth) || 128);
    this.defaultTimeoutMs = Math.max(0, Number(options.timeoutMs) || 0);
    this.unrefTimers = options.unrefTimers !== false;
    this.propagateAbortReason = options.propagateAbortReason !== false;
    this.errorFactory = typeof options.errorFactory === 'function' ? options.errorFactory : null;
    this.isStructuredError = typeof options.isStructuredError === 'function' ? options.isStructuredError : defaultStructuredError;
  }

  compile(descriptors, destination, options = {}) {
    if (typeof destination !== 'function') throw new PipelineContractError('Pipeline destination must be callable.');
    const stack = Array.isArray(descriptors) ? descriptors.slice() : [];
    if (stack.length > this.maxDepth) throw this._error('depth', `Pipeline stack exceeds ${this.maxDepth} entries.`, { maxDepth: this.maxDepth });
    if (stack.length === 0 && options.wrapEmpty !== true) return destination;

    const executor = this;
    return async function executeCompiledPipeline(input) {
      const context = options.preserveInput === true && input && typeof input === 'object'
        ? input
        : createPipelineContext(input, {
        app: options.app,
        container: options.container,
        protocol: options.protocol,
        route: options.route,
        name: options.name,
        signature: options.signature,
        legacyPassable: options.legacyPassable,
        wrapObject: options.wrapObject,
        metadata: options.metadata,
      });
      return await executor.execute(stack, destination, context, options);
    };
  }

  async execute(stack, destination, context, options = {}) {
    const route = options.route || context.route || null;
    const pipelineName = options.name || context.name || route?.nameOrSignature || 'anonymous';
    const started = now();
    const resolvedTargets = [];
    let index = -1;
    let result;
    let failure = null;

    this.metrics?.increment?.('pipeline_executions_total', { pipeline: pipelineName });
    this.metrics?.gauge?.('active_pipelines', (this.metrics?.gaugeValue?.('active_pipelines') || 0) + 1);
    this.recorder?.record?.('pipeline:started', { pipeline: pipelineName, protocol: context.protocol, route: route?.nameOrSignature || null });
    await this.hooks?.dispatch?.('pipeline:before', { context, stack, destination, options });

    const dispatch = async (position) => {
      if (position <= index) throw this._error('next', 'next() was called more than once.', { context, route, position, index });
      index = position;
      this._throwIfAborted(context, route);
      if (position === stack.length) return await destination(context);

      const descriptor = stack[position];
      let resolved;
      try {
        resolved = await this.resolver.resolve(descriptor, context);
      } catch (error) {
        throw error;
      }
      if (resolved.skipped) return await dispatch(position + 1);

      const target = resolved.target;
      resolvedTargets.push({ target, descriptor });
      this.metrics?.middleware?.(route);
      this.metrics?.increment?.('middleware_executions_total', { middleware: descriptor.name || descriptor.display || 'anonymous', protocol: context.protocol || 'generic' });
      const middlewareStarted = now();
      let nextCalled = false;
      let downstreamError = null;

      const next = async (error = undefined) => {
        if (error !== undefined && error !== null) throw error;
        if (nextCalled) throw this._error('next', 'next() was called more than once.', { context, route, descriptor });
        nextCalled = true;
        try { return await dispatch(position + 1); }
        catch (cause) { downstreamError = cause; throw cause; }
      };

      try {
        await this.hooks?.dispatch?.('middleware:before', { context, descriptor, target, position });
        const value = invokeTarget(target, descriptor, context, next, resolved.parameters, options);
        const output = await withDeadline(
          value,
          descriptor.timeoutMs ?? options.timeoutMs ?? this.defaultTimeoutMs,
          context.signal,
          this.unrefTimers,
          () => this._error('timeout', `Middleware '${descriptor.display}' timed out.`, { context, route, descriptor }),
          () => this._error('aborted', `Middleware '${descriptor.display}' was aborted.`, { context, route, descriptor, cause: context.signal?.reason }),
          this.propagateAbortReason,
        );
        this.metrics?.observe?.('middleware_duration_ms', now() - middlewareStarted, { middleware: descriptor.name || 'anonymous', result: 'ok' });
        await this.hooks?.dispatch?.('middleware:after', { context, descriptor, target, position, result: output });
        return output;
      } catch (cause) {
        this.metrics?.observe?.('middleware_duration_ms', now() - middlewareStarted, { middleware: descriptor.name || 'anonymous', result: 'error' });
        if (cause === downstreamError || this.isStructuredError(cause) || this._isOwnedError(cause)) throw cause;
        const wrapped = this._error('execution', `Middleware '${descriptor.display}' failed.`, { cause, context, route, descriptor });
        await this.hooks?.dispatch?.('middleware:error', { context, descriptor, target, position, error: wrapped });
        throw wrapped;
      } finally {
        await this.hooks?.dispatch?.('middleware:finally', { context, descriptor, target, position });
      }
    };

    try {
      result = await dispatch(0);
      this.metrics?.increment?.('pipeline_completions_total', { pipeline: pipelineName, result: 'ok' });
      await this.hooks?.dispatch?.('pipeline:after', { context, stack, result, options });
      return result;
    } catch (error) {
      failure = error;
      this.metrics?.increment?.('pipeline_completions_total', { pipeline: pipelineName, result: error?.code === 'SUPPORT_PIPELINE_ABORTED' ? 'aborted' : error?.code === 'SUPPORT_PIPELINE_TIMEOUT' ? 'timeout' : 'error' });
      this.recorder?.record?.('pipeline:failed', { pipeline: pipelineName, protocol: context.protocol, error: safeError(error) });
      await this.hooks?.dispatch?.('pipeline:error', { context, stack, error, options });
      throw error;
    } finally {
      if (options.terminate === true) await terminateTargets(resolvedTargets, context, result, failure, this);
      const durationMs = now() - started;
      this.metrics?.observe?.('pipeline_duration_ms', durationMs, { pipeline: pipelineName, result: failure ? 'error' : 'ok' });
      const active = Math.max(0, (this.metrics?.gaugeValue?.('active_pipelines') || 1) - 1);
      this.metrics?.gauge?.('active_pipelines', active);
      this.recorder?.record?.('pipeline:completed', { pipeline: pipelineName, protocol: context.protocol, durationMs, result: failure ? 'error' : 'ok' });
      await this.hooks?.dispatch?.('pipeline:finally', { context, stack, result, error: failure, options });
    }
  }

  _throwIfAborted(context, route) {
    if (!context.signal?.aborted) return;
    if (this.propagateAbortReason && context.signal.reason instanceof Error) throw context.signal.reason;
    throw this._error('aborted', 'Pipeline execution was aborted.', { context, route, cause: context.signal.reason });
  }

  _isOwnedError(error) {
    return error instanceof PipelineExecutionError || error instanceof PipelineTimeoutError || error instanceof PipelineAbortedError || error instanceof PipelineNextError;
  }

  _error(kind, message, details = {}) {
    if (this.errorFactory) return this.errorFactory(kind, message, details);
    const common = {
      cause: details.cause,
      phase: kind,
      details: {
        pipeline: details.context?.name || null,
        protocol: details.context?.protocol || null,
        route: details.route?.nameOrSignature || details.context?.route?.nameOrSignature || null,
        middleware: details.descriptor?.display || null,
        position: details.position,
      },
    };
    if (kind === 'timeout') return new PipelineTimeoutError(message, common);
    if (kind === 'aborted') return new PipelineAbortedError(message, common);
    if (kind === 'next') return new PipelineNextError(message, common);
    if (kind === 'contract' || kind === 'depth') return new PipelineContractError(message, common);
    return new PipelineExecutionError(message, common);
  }
}

function invokeTarget(target, descriptor, context, next, parameters, options) {
  const method = descriptor.method || options.method || 'handle';
  const callable = typeof target?.[method] === 'function'
    ? target[method].bind(target)
    : typeof target?.handle === 'function'
      ? target.handle.bind(target)
      : target;
  if (typeof callable !== 'function') throw new PipelineContractError(`Middleware '${descriptor.display}' is not callable.`, { details: { middleware: descriptor.display, method } });
  const protocols = descriptor.protocols.length ? descriptor.protocols : target?.protocols ? (Array.isArray(target.protocols) ? target.protocols : [target.protocols]) : [];
  if (protocols.length && !protocols.includes('*') && !protocols.includes(context.protocol)) {
    throw new PipelineContractError(`Middleware '${descriptor.display}' does not support protocol '${context.protocol}'.`, { details: { middleware: descriptor.display, protocol: context.protocol, protocols } });
  }
  const signature = descriptor.signature !== 'auto'
    ? descriptor.signature
    : target?.signature || callable.signature || options.signature || inferSignature(callable, context);
  if (signature === 'native') return callable(context.request, context.response, next, ...parameters);
  if (signature === 'socket') return callable(context.request?.socket || context.socket, next, ...parameters);
  if (signature === 'passable') return callable(context.passable, next, ...parameters);
  return callable(context, next, ...parameters);
}

function inferSignature(callable, context) {
  if (context.signature) return context.signature;
  if (context.legacyPassable) return 'passable';
  if (context.request && context.response && callable.length >= 3) return 'native';
  return 'context';
}

function defaultStructuredError(error) {
  if (!error || typeof error !== 'object') return false;
  const status = Number(error.status ?? error.statusCode);
  return (typeof error.code === 'string' && error.code.trim() !== '')
    || (Number.isInteger(status) && status >= 400 && status <= 599)
    || error.expose === true
    || error.retryable === true;
}

async function terminateTargets(records, context, result, error, executor) {
  for (let index = records.length - 1; index >= 0; index--) {
    const { target, descriptor } = records[index];
    const terminate = target?.terminate || target?.afterPipeline;
    if (typeof terminate !== 'function') continue;
    try { await terminate.call(target, context, result, error); }
    catch (cause) {
      executor.metrics?.increment?.('middleware_termination_errors_total', { middleware: descriptor.name || 'anonymous' });
      executor.recorder?.record?.('middleware:termination:error', { middleware: descriptor.display, error: safeError(cause) });
      if (error == null && executor.isStructuredError(cause)) throw cause;
    }
  }
}

function withDeadline(value, timeoutMs, signal, unrefTimers, timeoutError, abortError, propagateAbortReason = true) {
  if (signal?.aborted) return Promise.reject(propagateAbortReason && signal.reason instanceof Error ? signal.reason : abortError());
  const promise = Promise.resolve(value);
  if (!(timeoutMs > 0) && !signal) return promise;
  const racers = [promise];
  let timer = null;
  let abort = null;
  if (timeoutMs > 0) {
    racers.push(new Promise((_, reject) => {
      timer = setTimeout(() => reject(timeoutError()), timeoutMs);
      if (unrefTimers) timer.unref?.();
    }));
  }
  if (signal) {
    racers.push(new Promise((_, reject) => {
      abort = () => reject(propagateAbortReason && signal.reason instanceof Error ? signal.reason : abortError());
      signal.addEventListener('abort', abort, { once: true });
    }));
  }
  return Promise.race(racers).finally(() => {
    if (timer) clearTimeout(timer);
    if (signal && abort) signal.removeEventListener('abort', abort);
  });
}

export default PipelineExecutor;
