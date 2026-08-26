'use strict';

import { clone, redact } from '../support/index.js';

export class SettlementInspector {
  constructor(options = {}) { this.manager = options.manager || null; }
  async list(options = {}) { const provider = resolveProvider(this.manager, options.provider); for (const method of ['listSettlements','settlements','listPayouts','payouts']) if (typeof provider?.[method] === 'function') return { ok: true, supported: true, provider: options.provider, settlements: redact(clone(await provider[method](options))) }; return { ok: false, supported: false, provider: options.provider || null, reason: 'provider_settlement_api_unavailable' }; }
}
function resolveProvider(manager, name) { try { return manager?.driver?.(name) || manager?.registry?.get?.(name) || null; } catch { return null; } }
export default SettlementInspector;
