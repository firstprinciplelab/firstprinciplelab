'use strict';

import PhoneEnvelope from './PhoneEnvelope.js';
import PhoneContent from './PhoneContent.js';
import PhoneVariableContract from './PhoneVariableContract.js';
import PhoneMessagePolicy from './PhoneMessagePolicy.js';
import { clone, deepMerge, kebab } from '../support/index.js';

export class PhoneMessageDefinition {
  constructor(data = {}, context = {}) {
    this.data = data && typeof data === 'object' ? data : {};
    this.context = context && typeof context === 'object' ? context : {};
    Object.defineProperty(this, '__rawnodePhoneMessageDefinition', { value: true, enumerable: false });
  }

  name() { return this.constructor.messageName || this.constructor.name; }
  id() { return this.constructor.id || kebab(this.name().replace(/Message$/, '')); }
  category() { return this.constructor.category || 'transactional'; }
  channel() { return this.constructor.channel || 'sms'; }
  shouldQueue() { return this.constructor.queued === true; }
  locale() { return this.context.locale || this.data.locale || null; }
  theme() { return this.context.theme || this.data.theme || null; }
  tenant() { return this.context.tenant || this.context.tenantId || this.data.tenant || this.data.tenantId || null; }
  expiresAt() { return this.data.expiresAt || null; }
  envelope() { return PhoneEnvelope.create({ channel: this.channel(), to: this.data.to, from: this.data.from, provider: this.data.provider }); }
  content() { return PhoneContent.create({ data: this.data }); }
  variables() { return PhoneVariableContract.create({}); }
  policy() { return PhoneMessagePolicy.create({ category: this.category() }); }
  metadata() { return {}; }
  tags() { return []; }
  retryPolicy() { return {}; }
  idempotencyKey() { return this.data.idempotencyKey || null; }
  tracking() { return {}; }
  retention() { return {}; }

  async resolveContext(overrides = {}) {
    const envelope = PhoneEnvelope.create(await this.envelope(overrides));
    const content = PhoneContent.create(await this.content(overrides));
    const contract = PhoneVariableContract.create(await this.variables(overrides));
    const policy = PhoneMessagePolicy.create(await this.policy(overrides));
    const metadata = await this.metadata(overrides);
    const tags = await this.tags(overrides);
    const data = deepMerge({}, this.data, content.data, overrides.data || {});
    return {
      definition: this,
      id: this.id(),
      name: this.name(),
      category: await this.category(overrides),
      channel: envelope.channel || await this.channel(overrides),
      shouldQueue: await this.shouldQueue(overrides),
      envelope,
      content,
      contract,
      policy,
      data,
      metadata: metadata && typeof metadata === 'object' ? metadata : {},
      tags: Array.isArray(tags) ? tags : tags ? [tags] : [],
      locale: await this.locale(overrides),
      theme: await this.theme(overrides),
      tenant: await this.tenant(overrides),
      consent: overrides.consent ?? this.context.consent ?? this.data.consent ?? null,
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
      name: resolved.name,
      id: resolved.id,
      category: resolved.category,
      channel: resolved.channel,
      envelope: resolved.envelope.toJSON(),
      content: resolved.content.toJSON(),
      variables: resolved.contract.toJSON(),
      policy: resolved.policy.toJSON(),
      metadata: clone(resolved.metadata),
      tags: clone(resolved.tags),
      locale: resolved.locale,
      theme: resolved.theme,
      tenant: resolved.tenant,
    };
  }
}

export default PhoneMessageDefinition;
