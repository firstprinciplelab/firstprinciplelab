'use strict';

import { clone, redact } from '../support/index.js';

export class DisputeInspector {
  constructor(options = {}) { this.manager = options.manager || null; }
  async list(options = {}) { const provider = resolveProvider(this.manager, options.provider); for (const method of ['listDisputes','disputes']) if (typeof provider?.[method] === 'function') return { ok: true, supported: true, provider: options.provider, disputes: redact(clone(await provider[method](options))) }; return { ok: false, supported: false, provider: options.provider || null, reason: 'provider_dispute_api_unavailable' }; }
  async show(id, options = {}) { const provider = resolveProvider(this.manager, options.provider); for (const method of ['retrieveDispute','getDispute','dispute']) if (typeof provider?.[method] === 'function') return { ok: true, supported: true, dispute: redact(clone(await provider[method](id, options))) }; return { ok: false, supported: false, reason: 'provider_dispute_api_unavailable' }; }
}
function resolveProvider(manager, name) { try { return manager?.driver?.(name) || manager?.registry?.get?.(name) || null; } catch { return null; } }
export default DisputeInspector;
