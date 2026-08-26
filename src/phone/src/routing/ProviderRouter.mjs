'use strict';

import { PhoneConfigurationError, PhoneValidationError } from '../errors/index.mjs';
import { requiredCapabilities } from '../providers/capabilities.mjs';
import { OrderedStrategy } from './OrderedStrategy.mjs';
import { WeightedStrategy } from './WeightedStrategy.mjs';
import { LeastLatencyStrategy } from './LeastLatencyStrategy.mjs';
import { CostAwareStrategy } from './CostAwareStrategy.mjs';
import { GeoStrategy } from './GeoStrategy.mjs';

export class ProviderRouter {
  constructor(options = {}) {
    this.providers = options.providers || new Map();
    this.defaultProvider = String(options.defaultProvider || '').toLowerCase();
    this.fallbackProviders = (options.fallbackProviders || []).map((name) => String(name).toLowerCase());
    this.metrics = options.metrics || null;
    this.sticky = options.sticky || null;
    this.strategyName = options.strategy || 'ordered';
    this.strategies = new Map([
      ['ordered', new OrderedStrategy()],
      ['weighted', new WeightedStrategy({ ...(options.weighted || {}), metrics: this.metrics })],
      ['least-latency', new LeastLatencyStrategy({ metrics: this.metrics })],
      ['cost-aware', new CostAwareStrategy({ ...(options.costAware || {}), metrics: this.metrics })],
      ['geo', new GeoStrategy(options.geo || {})],
    ]);
    for (const [name, strategy] of Object.entries(options.strategies || {})) this.strategies.set(name, strategy);
  }

  registerStrategy(name, strategy) { if (!strategy || typeof strategy.route !== 'function') throw new TypeError('Routing strategy must expose route()'); this.strategies.set(String(name), strategy); return this; }

  async route(message, context = {}) {
    const explicit = message.provider ? [String(message.provider).toLowerCase()] : null;
    let candidates = explicit || [this.defaultProvider, ...(message.fallbackProviders?.length ? message.fallbackProviders : this.fallbackProviders)];
    candidates = Array.from(new Set(candidates.filter(Boolean)));
    if (!candidates.length) throw new PhoneConfigurationError('No phone provider is configured');
    for (const name of candidates) if (!this.providers.has(name)) throw new PhoneConfigurationError(`Phone provider is not configured: ${name}`, { details: { provider: name } });

    const required = requiredCapabilities(message);
    const capable = candidates.filter((name) => {
      const provider = this.providers.get(name);
      return required.every((capability) => provider.supports?.(capability) !== false);
    });
    if (!capable.length) throw new PhoneValidationError(`No configured provider supports: ${required.join(', ')}`, { code: 'PHONE_PROVIDER_CAPABILITY_MISMATCH', details: { required, candidates } });

    let ordered = capable;
    const stickyKey = message.tenantId && message.to ? `${message.tenantId}:${Array.isArray(message.to) ? message.to[0] : message.to}` : message.to;
    if (!explicit && this.sticky && stickyKey) {
      const preferred = await this.sticky.get(stickyKey);
      if (preferred && capable.includes(preferred)) ordered = [preferred, ...capable.filter((name) => name !== preferred)];
    }
    const strategy = this.strategies.get(context.strategy || this.strategyName) || this.strategies.get('ordered');
    ordered = await strategy.route(ordered, { ...context, message, metrics: this.metrics });
    return { providers: ordered, requiredCapabilities: required, stickyKey };
  }

  async remember(stickyKey, provider) { if (this.sticky && stickyKey) await this.sticky.set(stickyKey, provider); }
}

export default ProviderRouter;
