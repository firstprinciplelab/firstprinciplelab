'use strict';

export default class UserDomainAudit {
  constructor(app) {
    this.app = app;
    this.logger = app?.resolve?.('logger') || console;
  }

  handle(eventName, firstArg, ...rest) {
    const events = this.app?.resolve?.('events');
    const ctxId = events?.getContextId?.() ?? null;

    // firstArg could be:
    // - a class-based event (UserRegistered)
    // - a payload object (if dispatch('user:...', payload))
    this.logger.info('[UserDomainAudit]', {
      ctxId,
      eventName,
      kind: firstArg?.constructor?.name || typeof firstArg
    });
  }
}
