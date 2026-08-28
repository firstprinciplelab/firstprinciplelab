'use strict';

import { IdentityConfigurationError } from '../Errors/IdentityErrors.js';

function candidate(module) { return module?.default ?? module?.Hash ?? module?.hash ?? module; }

export default class RawNodeHashBridge {
  constructor(service, { strict = true } = {}) { this.service = candidate(service); this.strict = strict; }

  async hash(password) {
    for (const name of ['make', 'hash', 'create', 'encode']) {
      if (typeof this.service?.[name] === 'function') return this.service[name](password);
    }
    if (typeof this.service === 'function') return this.service(password);
    throw new IdentityConfigurationError('RawNode Hash is required but no supported hash method is available.');
  }

  async verify(password, digest) {
    for (const name of ['verify', 'check', 'compare', 'matches']) {
      if (typeof this.service?.[name] === 'function') return Boolean(await this.service[name](password, digest));
    }
    throw new IdentityConfigurationError('RawNode Hash is required but no supported verification method is available.');
  }

  diagnostics() {
    return { bound: Boolean(this.service), hash: ['make','hash','create','encode'].find((name) => typeof this.service?.[name] === 'function') || null, verify: ['verify','check','compare','matches'].find((name) => typeof this.service?.[name] === 'function') || null };
  }
}
