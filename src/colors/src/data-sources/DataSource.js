'use strict';

function abortReason(signal, fallback = 'Data source aborted.') {
  if (signal?.reason instanceof Error) return signal.reason;
  const error = new Error(signal?.reason ? String(signal.reason) : fallback);
  error.name = 'AbortError';
  error.code = 'COLORS_DATA_SOURCE_ABORTED';
  return error;
}

export function throwIfAborted(signal) {
  if (signal?.aborted) throw abortReason(signal);
}

export function delay(ms, options = {}) {
  const duration = Math.max(0, Number(ms) || 0);
  const signal = options.signal || null;

  throwIfAborted(signal);

  return new Promise((resolve, reject) => {
    let settled = false;
    let timer = null;

    const cleanup = () => {
      if (timer) clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', onAbort);
    };

    const finish = (callback, value) => {
      if (settled) return;
      settled = true;
      cleanup();
      callback(value);
    };

    const onAbort = () => finish(reject, abortReason(signal));

    timer = setTimeout(() => finish(resolve), duration);
    if (typeof timer.unref === 'function' && options.unref !== false) timer.unref();
    if (signal) signal.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * Base contract for pull- and interval-driven data sources.
 *
 * Implementations override read(context). The base stream() helper performs an
 * immediate read, then waits between reads without leaking AbortSignal
 * listeners. The iterator is lazy and opens no resources before iteration.
 */
export class DataSource {
  async read(_context = {}) {
    throw new Error(`${this.constructor.name}.read() must be implemented.`);
  }

  stream(options = {}) {
    const source = this;
    const signal = options.signal || null;
    const intervalMs = Math.max(0, Number(options.intervalMs ?? 1000) || 0);
    const maxReads = Number.isFinite(Number(options.maxReads))
      ? Math.max(0, Math.trunc(Number(options.maxReads)))
      : Infinity;

    return {
      async *[Symbol.asyncIterator]() {
        let index = 0;

        while (index < maxReads) {
          throwIfAborted(signal);

          try {
            const value = await source.read({ ...options, signal, index });
            throwIfAborted(signal);
            yield value;
          } catch (error) {
            if (signal?.aborted) throw abortReason(signal);

            if (typeof options.onError === 'function') {
              const decision = await options.onError(error, { source, index, options });
              if (decision === 'continue' || decision === true) {
                index++;
                if (index < maxReads && intervalMs > 0) {
                  await delay(intervalMs, { signal, unref: options.unref });
                }
                continue;
              }
              if (decision === 'stop' || decision === false) return;
            }

            if (options.continueOnError === true) {
              index++;
              if (index < maxReads && intervalMs > 0) {
                await delay(intervalMs, { signal, unref: options.unref });
              }
              continue;
            }

            throw error;
          }

          index++;
          if (index < maxReads && intervalMs > 0) {
            await delay(intervalMs, { signal, unref: options.unref });
          }
        }
      },
    };
  }

  async close() {}

  async dispose() {
    await this.close();
  }

  async [Symbol.asyncDispose]() {
    await this.close();
  }
}

export default DataSource;
