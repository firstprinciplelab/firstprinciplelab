'use strict';

import { clone, deepFreeze, maskPhone, recipientHash, sha256 } from '../support/index.js';

export class PhoneRenderResult {
  constructor(input = {}) {
    this.definition = input.definition || null;
    this.id = input.id || null;
    this.category = input.category || 'transactional';
    this.channel = input.channel || input.envelope?.channel || 'sms';
    this.envelope = input.envelope || null;
    this.text = String(input.text || '');
    this.caption = input.caption == null ? null : String(input.caption);
    this.analysis = deepFreeze(clone(input.analysis || {}));
    this.links = Object.freeze([...(input.links || [])]);
    this.data = deepFreeze(clone(input.data || {}));
    this.redactedData = deepFreeze(clone(input.redactedData || {}));
    this.metadata = deepFreeze(clone(input.metadata || {}));
    this.tags = Object.freeze([...(input.tags || [])]);
    this.locale = input.locale || null;
    this.theme = input.theme || null;
    this.tenant = input.tenant || null;
    this.expiresAt = input.expiresAt || null;
    this.idempotencyKey = input.idempotencyKey || null;
    this.policy = input.policy || null;
    this.policyResult = input.policyResult || null;
    this.variableValidation = input.variableValidation || null;
    this.diagnostics = deepFreeze(clone(input.diagnostics || {}));
    this.durationMs = Number(input.durationMs || 0);
    this.hash = input.hash || sha256(this.text);
    Object.freeze(this);
  }

  providerPayload(options = {}) {
    const recipients = this.envelope?.to || [];
    return {
      to: options.includeRecipients ? [...recipients] : recipients.map(maskPhone),
      recipientHashes: recipients.map((value) => recipientHash(value, options.recipientHashSecret || '')),
      from: options.includeRecipients ? this.envelope?.from : maskPhone(this.envelope?.from),
      message: options.includeBody ? this.text : `[message:${this.hash.slice(0, 16)}]`,
      media: [...(this.envelope?.media || [])],
      provider: this.envelope?.provider || null,
      idempotencyKey: options.includeIdempotency ? this.idempotencyKey : this.idempotencyKey ? '[configured]' : null,
      metadata: clone(this.metadata),
    };
  }

  toJSON(options = {}) {
    const bodyAllowed = options.includeBody !== false;
    const verificationRedacted = this.category === 'verification'
      && options.includeSensitive !== true;
    const text = !bodyAllowed
      ? `[message:${this.hash.slice(0, 16)}]`
      : verificationRedacted
        ? `[verification-message:${this.hash.slice(0, 16)}]`
        : this.text;

    return {
      ok: true,
      definition: this.definition,
      id: this.id,
      category: this.category,
      channel: this.channel,
      envelope: {
        channel: this.envelope?.channel,
        to: (this.envelope?.to || []).map(maskPhone),
        from: maskPhone(this.envelope?.from),
        provider: this.envelope?.provider || null,
        media: [...(this.envelope?.media || [])],
      },
      text,
      caption: !bodyAllowed && this.caption ? '[caption]' : this.caption,
      analysis: clone(this.analysis),
      links: [...this.links],
      data: options.includeSensitive === true ? clone(this.data) : clone(this.redactedData),
      metadata: clone(this.metadata),
      tags: [...this.tags],
      locale: this.locale,
      theme: this.theme,
      tenant: this.tenant,
      expiresAt: this.expiresAt,
      idempotency: this.idempotencyKey ? 'configured' : 'missing',
      policy: this.policy?.toJSON?.() || clone(this.policy),
      policyResult: this.policyResult ? clone(this.policyResult) : null,
      diagnostics: clone(this.diagnostics),
      durationMs: this.durationMs,
      hash: this.hash,
    };
  }
}

export default PhoneRenderResult;
