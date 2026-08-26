'use strict';

import { RateLimitError } from '../errors/index.mjs';
import { MemoryRateLimitStore } from '../reliability/MemoryRateLimitStore.mjs';

export class TenantQuotaPolicy {
  constructor(options = {}) { this.enabled = options.enabled === true; this.limit = Math.max(1, Number(options.limit) || 10_000); this.intervalMs = Math.max(1000, Number(options.intervalMs) || 24 * 60 * 60 * 1000); this.store = options.store || new MemoryRateLimitStore(options); }
  async evaluate(message) {
    if (!this.enabled || !message.tenantId) return { allowed: true };
    const result = await this.store.acquire(`tenant:${message.tenantId}`, { limit: this.limit, intervalMs: this.intervalMs });
    if (!result.allowed) throw new RateLimitError('Tenant phone quota exceeded', { details: result });
    return { allowed: true, remaining: result.remaining };
  }
}
export default TenantQuotaPolicy;
