'use strict';

const MailEnvelope = require('./MailEnvelope');
const MailContent = require('./MailContent');
const MailVariableContract = require('./MailVariableContract');
const { clone, deepMerge, kebab } = require('../support');

class Mailable {
  constructor(data = {}, context = {}) {
    this.data = data && typeof data === 'object' ? data : {};
    this.context = context && typeof context === 'object' ? context : {};
    Object.defineProperty(this, '__rawnodeMailable', { value: true, enumerable: false });
  }

  name() { return this.constructor.mailName || this.constructor.name; }
  id() { return this.constructor.id || kebab(this.name().replace(/Mail$/, '')); }
  category() { return this.constructor.category || 'transactional'; }
  shouldQueue() { return this.constructor.queued === true; }
  locale() { return this.context.locale || this.data.locale || null; }
  theme() { return this.context.theme || this.data.theme || null; }
  tenant() { return this.context.tenant || this.context.tenantId || this.data.tenant || this.data.tenantId || null; }
  expiresAt() { return null; }
  envelope() { return MailEnvelope.create({}); }
  content() { return MailContent.create({ data: this.data }); }
  variables() { return MailVariableContract.create({}); }
  attachments() { return []; }
  metadata() { return {}; }
  tags() { return []; }
  tracking() { return {}; }
  retention() { return {}; }
  retryPolicy() { return {}; }
  middleware() { return []; }
  idempotencyKey() { return null; }

  async resolveContext(overrides = {}) {
    const envelope = MailEnvelope.create(await this.envelope(overrides));
    const content = MailContent.create(await this.content(overrides));
    const metadata = await this.metadata(overrides);
    const tags = await this.tags(overrides);
    const attachments = await this.attachments(overrides);
    const contract = MailVariableContract.create(await this.variables(overrides));
    const data = deepMerge({}, this.data, content.data, overrides.data || {});
    return {
      mailable: this,
      id: this.id(),
      name: this.name(),
      category: await this.category(overrides),
      shouldQueue: await this.shouldQueue(overrides),
      envelope,
      content,
      contract,
      data,
      attachments: Array.isArray(attachments) ? attachments : [],
      metadata: metadata && typeof metadata === 'object' ? metadata : {},
      tags: Array.isArray(tags) ? tags : (tags ? [tags] : []),
      locale: await this.locale(overrides),
      theme: await this.theme(overrides),
      tenant: await this.tenant(overrides),
      expiresAt: await this.expiresAt(overrides),
      idempotencyKey: await this.idempotencyKey(overrides),
      retryPolicy: clone(await this.retryPolicy(overrides)),
      tracking: clone(await this.tracking(overrides)),
      retention: clone(await this.retention(overrides)),
    };
  }

  async toJSON() {
    const resolved = await this.resolveContext();
    return {
      mailable: resolved.name,
      id: resolved.id,
      category: resolved.category,
      envelope: resolved.envelope.toJSON(),
      content: resolved.content.toJSON(),
      variables: resolved.contract.toJSON(),
      metadata: clone(resolved.metadata),
      tags: clone(resolved.tags),
      locale: resolved.locale,
      theme: resolved.theme,
      tenant: resolved.tenant,
    };
  }
}

module.exports = Mailable;
module.exports.Mailable = Mailable;
