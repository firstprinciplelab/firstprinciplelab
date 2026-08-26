"use strict";

const { normalizeProviderName } = require('../support/utilities.cjs');

class ProviderRouter {
  constructor(options = {}, dependencies = {}) {
    this.defaultProvider = normalizeProviderName(options.defaultProvider);
    this.fallbackProviders = (options.fallbackProviders || []).map(normalizeProviderName).filter(Boolean);
    this.strategy = options.strategy || 'ordered';
    this.weights = options.weights || {};
    this.metrics = dependencies.metrics || null;
  }

  route(message, providers) {
    const explicit = message.provider;
    let names;
    if (explicit) names = [explicit, ...(message.fallbackProviders || [])];
    else names = [this.defaultProvider, ...(message.fallbackProviders || this.fallbackProviders)];
    names = Array.from(new Set(names.map(normalizeProviderName).filter((name) => providers.has(name))));
    if (this.strategy === 'least-latency' && !explicit) names.sort((a, b) => this._latency(a) - this._latency(b));
    if (this.strategy === 'weighted' && !explicit) names = weightedOrder(names, this.weights);
    return names;
  }

  requiredCapabilities(message) {
    const required = new Set(['sms']);
    if (message.isMms) required.add('mms');
    if (message.isUnicode) required.add('unicode');
    if (message.callbackUrl) required.add('status-callback');
    return required;
  }

  supports(provider, required) {
    if (!provider || typeof provider.supports !== 'function') return required.size === 1 && required.has('sms');
    for (const capability of required) if (!provider.supports(capability)) return false;
    return true;
  }

  _latency(provider) {
    const stats = this.metrics?.providers?.get?.(provider);
    const completed = (stats?.successes || 0) + (stats?.failures || 0);
    return completed ? stats.latencyMs / completed : Number.MAX_SAFE_INTEGER / 2;
  }
}

function weightedOrder(names, weights) {
  return names.slice().sort((a, b) => Number(weights[b] || 1) - Number(weights[a] || 1));
}

module.exports = { ProviderRouter };
