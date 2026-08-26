"use strict";

/**
 * Dispatcher — thin adapter reserved for future extension.
 * Currently, Mailer calls MailJobQueue directly; this exists to keep file layout parity.
 */
class Dispatcher {
  constructor(queue) {
    this.queue = queue;
  }
  send(message, cfg) {
    return this.queue.enqueue(message, cfg || {});
  }
  sendBatch(messages, cfg) {
    return this.queue.enqueueBatch(messages, cfg || {});
  }
}

module.exports = Dispatcher;


