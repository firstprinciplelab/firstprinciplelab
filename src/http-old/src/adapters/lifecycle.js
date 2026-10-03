'use strict';

import { performance } from 'node:perf_hooks';

/**
 * Attach the same completion accounting used by the managed server to requests
 * dispatched through embedding, Fetch, serverless, and protocol adapters.
 */
export function attachAdapterLifecycle(app, req, res, options = {}) {
  if (!app || !req || !res || req._rawnodeAdapterLifecycle) return req?._rawnodeAdapterLifecycle || null;
  // The ultra/compat fast path intentionally has no request-level lifecycle
  // work. Re-evaluate this for every request so enabling metrics/hooks/context
  // after an adapter was created takes effect immediately.
  const explicitContext = options.context != null || options.force === true;
  if (app._fastRequestPath === true && !explicitContext) return null;

  const startedAt = performance.now();
  const contextFields = options.context && typeof options.context === 'object'
    ? options.context
    : null;
  const context = app._beginRequest?.(req, res, {
    ...(contextFields || {}),
    transport: options.transport || contextFields?.transport || 'adapter',
    adapter: true,
    adapterContext: options.context ?? null,
    force: explicitContext,
  }) || null;
  let finalized = false;

  const resolveValue = (value) => typeof value === 'function' ? value() : value;
  const finalize = (event = 'finish', error = null) => {
    if (finalized) return false;
    finalized = true;
    res.off?.('finish', onFinish);
    res.off?.('close', onClose);
    req.off?.('aborted', onAbort);
    const aborted = event === 'aborted' || (event === 'close' && !res.writableFinished);
    try {
      if (aborted) context?.abort?.(error || Object.assign(new Error('Adapter request aborted'), {
        code: 'HTTP_ADAPTER_ABORTED',
      }));
      app._finishRequest?.(req, res, {
        event,
        error,
        aborted,
        adapter: true,
        transport: options.transport || 'adapter',
        durationMs: performance.now() - startedAt,
        requestBytes: resolveValue(options.requestBytes),
        responseBytes: resolveValue(options.responseBytes),
      });
    } catch (lifecycleError) {
      try { app._onLateError?.(lifecycleError, req, res); } catch {}
    }
    return true;
  };
  const onFinish = () => finalize('finish');
  const onClose = () => finalize('close');
  const onAbort = () => finalize('aborted', Object.assign(new Error('Adapter request aborted'), {
    code: 'HTTP_ADAPTER_ABORTED',
  }));

  if (options.automatic !== false) {
    res.once?.('finish', onFinish);
    res.once?.('close', onClose);
    req.once?.('aborted', onAbort);
  }

  const lifecycle = {
    context,
    finalize,
    get finalized() { return finalized; },
  };
  Object.defineProperty(req, '_rawnodeAdapterLifecycle', {
    configurable: true,
    enumerable: false,
    writable: true,
    value: lifecycle,
  });
  return lifecycle;
}

export default attachAdapterLifecycle;
