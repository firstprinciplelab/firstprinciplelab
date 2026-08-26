'use strict';

import { PaymentAbortError } from '../errors/PaymentError.mjs';

export class Clock {
  now() { return Date.now(); }
  iso() { return new Date(this.now()).toISOString(); }

  sleep(ms, signal) {
    if (signal?.aborted) return Promise.reject(signal.reason || new PaymentAbortError());
    return new Promise((resolve, reject) => {
      const timer = setTimeout(done, Math.max(0, Number(ms) || 0));
        const onAbort = () => finish(signal.reason || new PaymentAbortError());
      signal?.addEventListener?.('abort', onAbort, { once: true });
      function done() { cleanup(); resolve(); }
      function finish(error) { cleanup(); reject(error); }
      function cleanup() { clearTimeout(timer); signal?.removeEventListener?.('abort', onAbort); }
    });
  }
}

export default Clock;
