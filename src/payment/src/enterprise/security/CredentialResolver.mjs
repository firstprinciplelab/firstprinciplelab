'use strict';

import { PaymentConfigurationError } from '../errors/PaymentError.mjs';

export class CredentialResolver {
  constructor(source, options = {}) {
    this.source = source;
    this.name = options.name || 'payment credential';
    this.required = options.required !== false;
  }

  async resolve(context = {}) {
    let value = await resolveSource(this.source, context);
    if (value && typeof value === 'object' && !Buffer.isBuffer(value)) {
      const account = context.providerAccount || context.accountId || context.tenantId;
      if (account && value.accounts && Object.hasOwn(value.accounts, account)) value = value.accounts[account];
      else if (value.primary != null) value = value.primary;
      else if (value.default != null) value = value.default;
      else if (value.value != null) value = value.value;
      else if (value.secret != null) value = value.secret;
      else if (value.apiKey != null) value = value.apiKey;
    }
    if (Buffer.isBuffer(value)) value = value.toString('utf8');
    if (value != null) value = String(value).trim();
    if (!value && this.required) throw new PaymentConfigurationError(`${this.name} is missing.`);
    return value || null;
  }
}

async function resolveSource(source, context) {
  if (typeof source === 'function') return source(context);
  if (source && typeof source.resolve === 'function') return source.resolve(context);
  if (source && typeof source.get === 'function') {
    const key = context.providerAccount || context.accountId || context.tenantId || 'default';
    return source.get(key, context);
  }
  if (Array.isArray(source)) {
    const account = context.providerAccount || context.accountId || context.tenantId;
    const match = source.find((item) => account && [item?.id, item?.accountId, item?.tenantId].includes(account))
      || source.find((item) => item?.primary === true)
      || source[0];
    return resolveSource(match?.value ?? match?.secret ?? match?.apiKey ?? match, context);
  }
  return source;
}

export default CredentialResolver;
