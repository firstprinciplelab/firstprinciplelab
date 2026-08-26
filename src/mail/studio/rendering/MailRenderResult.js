'use strict';

const { clone, redact, sha256 } = require('../support');

class MailRenderResult {
  constructor(options = {}) {
    this.mailable = options.mailable || null;
    this.id = options.id || null;
    this.category = options.category || 'transactional';
    this.envelope = options.envelope || {};
    this.subject = String(options.subject || '');
    this.preheader = String(options.preheader || '');
    this.html = String(options.html || '');
    this.text = String(options.text || '');
    this.data = options.data || {};
    this.attachments = Array.isArray(options.attachments) ? options.attachments : [];
    this.metadata = options.metadata || {};
    this.tags = Array.isArray(options.tags) ? options.tags : [];
    this.contract = options.contract || null;
    this.variableValidation = options.variableValidation || null;
    this.markdown = options.markdown || null;
    this.locale = options.locale || null;
    this.theme = options.theme || null;
    this.tenant = options.tenant || null;
    this.expiresAt = options.expiresAt || null;
    this.idempotencyKey = options.idempotencyKey || this.envelope.idempotencyKey || null;
    this.tracking = options.tracking || {};
    this.retention = options.retention || {};
    this.renderedAt = options.renderedAt || new Date().toISOString();
    this.durationMs = Number(options.durationMs) || 0;
    this.warnings = Array.isArray(options.warnings) ? options.warnings : [];
    this.hash = sha256(`${this.subject}\0${this.html}\0${this.text}`);
  }

  toMessage(overrides = {}) {
    const envelope = typeof this.envelope?.toJSON === 'function' ? this.envelope.toJSON() : { ...this.envelope };
    return {
      ...envelope,
      subject: overrides.subject ?? this.subject,
      html: overrides.html ?? this.html,
      text: overrides.text ?? this.text,
      attachments: overrides.attachments ?? this.attachments,
      metadata: { ...this.metadata, ...(overrides.metadata || {}), mailable: this.mailable, mailRenderHash: this.hash },
      tags: [...this.tags, ...(overrides.tags || [])],
      category: this.category,
      preheader: this.preheader,
      locale: this.locale,
      theme: this.theme,
      tenant: this.tenant,
      expiresAt: this.expiresAt,
      idempotencyKey: overrides.idempotencyKey ?? this.idempotencyKey,
      tracking: this.tracking,
      retention: this.retention,
      ...overrides,
    };
  }

  toJSON(options = {}) {
    return {
      ok: true,
      mailable: this.mailable,
      id: this.id,
      category: this.category,
      envelope: options.includeRecipients === true ? clone(this.envelope) : redact(this.envelope, { redactBodies: false }),
      subject: this.subject,
      preheader: this.preheader,
      html: options.includeContent === true ? this.html : undefined,
      text: options.includeContent === true ? this.text : undefined,
      htmlBytes: Buffer.byteLength(this.html),
      textBytes: Buffer.byteLength(this.text),
      attachments: this.attachments.map((attachment) => ({
        filename: attachment?.filename || attachment?.name || null,
        contentType: attachment?.contentType || attachment?.type || null,
        bytes: attachment?.bytes || attachment?.size || null,
        inline: attachment?.inline === true,
      })),
      metadata: redact(this.metadata),
      tags: clone(this.tags),
      locale: this.locale,
      theme: this.theme,
      tenant: this.tenant,
      expiresAt: this.expiresAt,
      idempotencyKey: this.idempotencyKey,
      renderedAt: this.renderedAt,
      durationMs: this.durationMs,
      hash: this.hash,
      warnings: clone(this.warnings),
      variables: this.variableValidation ? {
        ok: this.variableValidation.ok,
        bytes: this.variableValidation.bytes,
        errors: clone(this.variableValidation.errors),
        warnings: clone(this.variableValidation.warnings),
      } : null,
      markdown: this.markdown ? {
        filePath: this.markdown.filePath || null,
        meta: clone(this.markdown.meta || {}),
        title: this.markdown.title || null,
      } : null,
    };
  }
}

module.exports = MailRenderResult;
module.exports.MailRenderResult = MailRenderResult;
