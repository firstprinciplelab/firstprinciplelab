'use strict';

import { TcpAuthenticationError, TcpTimeoutError } from '../errors/TcpError.js';

function abortReason(signal, fallback) {
  return signal?.reason instanceof Error ? signal.reason : fallback;
}

export class HandshakeAuthenticator {
  constructor(options = {}) {
    this.resolver = options.resolver || options.authenticate || null;
    this.required = options.required !== false;
    this.timeoutMs = Math.max(0, Number(options.timeoutMs) || 5000);
    this.unrefTimers = options.unrefTimers === true;
  }

  async authenticate(socket, context = {}) {
    if (!this.resolver) {
      if (this.required) throw new TcpAuthenticationError('No TCP handshake authenticator configured');
      return null;
    }

    const externalSignal = context.signal || null;
    if (externalSignal?.aborted) {
      throw abortReason(externalSignal, new TcpAuthenticationError('TCP authentication aborted', { code: 'TCP_AUTH_ABORTED' }));
    }

    const controller = new AbortController();
    let timer = null;
    let rejectDeadline = null;
    let onExternalAbort = null;

    const deadline = new Promise((_, reject) => { rejectDeadline = reject; });

    if (this.timeoutMs > 0) {
      timer = setTimeout(() => {
        const error = new TcpTimeoutError('TCP authentication timed out', {
          code: 'TCP_AUTH_TIMEOUT',
          phase: 'authentication',
          meta: { timeoutMs: this.timeoutMs },
        });
        controller.abort(error);
        rejectDeadline(error);
      }, this.timeoutMs);
      if (this.unrefTimers) timer.unref?.();
    }

    if (externalSignal) {
      onExternalAbort = () => {
        const error = abortReason(externalSignal, new TcpAuthenticationError('TCP authentication aborted', { code: 'TCP_AUTH_ABORTED' }));
        controller.abort(error);
        rejectDeadline(error);
      };
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }

    const operation = Promise.resolve().then(() => this.resolver(socket, {
      ...context,
      signal: controller.signal,
    }));

    try {
      const principal = this.timeoutMs > 0 || externalSignal
        ? await Promise.race([operation, deadline])
        : await operation;

      if (!principal && this.required) throw new TcpAuthenticationError();
      return principal || null;
    } finally {
      if (timer) clearTimeout(timer);
      if (externalSignal && onExternalAbort) externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }

  middleware() {
    return async (socket, next) => {
      socket.data ||= Object.create(null);
      socket.data.principal = await this.authenticate(socket, socket.context || {});
      return next();
    };
  }
}

export default HandshakeAuthenticator;
