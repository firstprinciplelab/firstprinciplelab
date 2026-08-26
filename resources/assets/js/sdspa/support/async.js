export function createDeferred() {
  let resolve;
  let reject;
  const promise = new Promise((ok, fail) => { resolve = ok; reject = fail; });
  return { promise, resolve, reject };
}

export function withTimeout(promise, timeoutMs, options = {}) {
  const ms = Math.max(1, Number(timeoutMs) || 15_000);
  let timer;
  return Promise.race([
    Promise.resolve(promise).finally(() => clearTimeout(timer)),
    new Promise((_, reject) => {
      timer = setTimeout(() => {
        const error = new Error(options.message || `Operation timed out after ${ms}ms.`);
        error.code = options.code || 'SDSPA_TIMEOUT';
        reject(error);
      }, ms);
    }),
  ]);
}

export function nextFrame() { return new Promise((resolve) => requestAnimationFrame(() => resolve())); }
export function idle(callback, timeout = 1_000) {
  if ('requestIdleCallback' in globalThis) return requestIdleCallback(callback, { timeout });
  return setTimeout(() => callback({ didTimeout: false, timeRemaining: () => 0 }), 1);
}
export function cancelIdle(handle) {
  if ('cancelIdleCallback' in globalThis) cancelIdleCallback(handle);
  else clearTimeout(handle);
}
export function microtask() { return Promise.resolve(); }

export async function retry(operation, options = {}) {
  const attempts = Math.max(1, Number(options.attempts || options.retries + 1) || 1);
  let error;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try { return await operation(attempt); }
    catch (candidate) {
      error = candidate;
      if (attempt >= attempts || options.signal?.aborted) break;
      const delay = Math.min(Number(options.maxDelayMs || 1_000), Number(options.delayMs || 50) * 2 ** (attempt - 1));
      await new Promise((resolve, reject) => {
        const timer = setTimeout(resolve, delay);
        options.signal?.addEventListener('abort', () => { clearTimeout(timer); reject(options.signal.reason || new DOMException('Aborted', 'AbortError')); }, { once: true });
      });
    }
  }
  throw error;
}
