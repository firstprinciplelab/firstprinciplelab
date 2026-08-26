'use strict';

const { array, clone, isPlainObject } = require('../support');

class MailEnvelope {
  constructor(options = {}) {
    const source = isPlainObject(options) ? options : {};
    this.from = source.from ?? null;
    this.fromName = source.fromName ?? source.name ?? null;
    this.sender = source.sender ?? null;
    this.replyTo = source.replyTo ?? source.reply_to ?? null;
    this.to = Object.freeze(array(source.to).filter(Boolean));
    this.cc = Object.freeze(array(source.cc).filter(Boolean));
    this.bcc = Object.freeze(array(source.bcc).filter(Boolean));
    this.subject = source.subject == null ? null : source.subject;
    this.headers = Object.freeze({ ...(source.headers || {}) });
    this.tags = Object.freeze(array(source.tags ?? source.tag).filter(Boolean).map(String));
    this.priority = ['high', 'normal', 'low'].includes(String(source.priority || '').toLowerCase())
      ? String(source.priority).toLowerCase()
      : 'normal';
    this.list = source.list && typeof source.list === 'object' ? Object.freeze({ ...source.list }) : null;
    this.listUnsubscribe = source.listUnsubscribe ?? null;
    this.provider = source.provider ?? null;
    this.providerPolicy = source.providerPolicy ?? source.policy ?? null;
    this.idempotencyKey = source.idempotencyKey ?? null;
    this.scheduleAt = source.scheduleAt ?? null;
    this.expiresAt = source.expiresAt ?? null;
    Object.freeze(this);
  }

  static create(options = {}) { return options instanceof MailEnvelope ? options : new MailEnvelope(options); }

  toJSON() {
    return clone({
      from: this.from,
      fromName: this.fromName,
      sender: this.sender,
      replyTo: this.replyTo,
      to: this.to,
      cc: this.cc,
      bcc: this.bcc,
      subject: this.subject,
      headers: this.headers,
      tags: this.tags,
      priority: this.priority,
      list: this.list,
      listUnsubscribe: this.listUnsubscribe,
      provider: this.provider,
      providerPolicy: this.providerPolicy,
      idempotencyKey: this.idempotencyKey,
      scheduleAt: this.scheduleAt,
      expiresAt: this.expiresAt,
    });
  }
}

module.exports = MailEnvelope;
module.exports.MailEnvelope = MailEnvelope;
