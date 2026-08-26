'use strict';

export default class LogHttpLifecycle {
  constructor(app) {
    this.app = app;
    this.logger = app?.resolve?.('logger') || console;
  }

  onRequest(req, res) {
    // If your Kernel runs inside EventBus context, you can correlate:
    const events = this.app?.resolve?.('events');
    const ctxId = events?.getContextId?.() ?? null;

    this.logger.info('[HTTP] received', {
      ctxId,
      method: req?.method,
      path: (typeof req?.path === 'function' ? req.path() : req?.path) || req?.url
    });
  }

  onFinished(req, res, meta) {
    const events = this.app?.resolve?.('events');
    const ctxId = events?.getContextId?.() ?? null;

    this.logger.info('[HTTP] finished', {
      ctxId,
      statusCode: meta?.statusCode ?? res?.raw?.statusCode,
      durationMs: meta?.durationMs
    });
  }
}
