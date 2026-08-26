'use strict';

import { Money } from '../domain/Money.mjs';
import { PaymentConfigurationError } from '../errors/PaymentError.mjs';

export class ExchangeRateManager {
  constructor(options = {}) {
    this.providers = new Map();
    this.defaultProvider = options.defaultProvider || null;
    this.cache = options.cache || null;
    this.ttlMs = options.ttlMs || 5 * 60 * 1_000;
    for (const [name, provider] of Object.entries(options.providers || {})) this.register(name, provider);
  }

  register(name, provider) {
    if (!provider || typeof provider.quote !== 'function') throw new TypeError('Exchange-rate providers must expose quote().');
    this.providers.set(String(name), provider);
    if (!this.defaultProvider) this.defaultProvider = String(name);
    return this;
  }

  async quote(fromCurrency, toCurrency, options = {}) {
    const from = String(fromCurrency).toUpperCase();
    const to = String(toCurrency).toUpperCase();
    if (from === to) return Object.freeze({ from, to, rate: 1, provider: 'identity', quotedAt: new Date().toISOString(), expiresAt: null });
    const providerName = options.provider || this.defaultProvider;
    const provider = this.providers.get(providerName);
    if (!provider) throw new PaymentConfigurationError(`Exchange-rate provider [${providerName}] is not configured.`);
    const cacheKey = `fx:${providerName}:${from}:${to}`;
    const cached = this.cache?.get(cacheKey);
    if (cached) return cached;
    const quote = await provider.quote(from, to, options);
    const normalized = Object.freeze({
      from,
      to,
      rate: Number(quote.rate),
      provider: providerName,
      quotedAt: quote.quotedAt || new Date().toISOString(),
      expiresAt: quote.expiresAt || new Date(Date.now() + (options.ttlMs || this.ttlMs)).toISOString(),
      raw: quote.raw,
    });
    if (!Number.isFinite(normalized.rate) || normalized.rate <= 0) throw new Error('Exchange-rate provider returned an invalid rate.');
    this.cache?.set(cacheKey, normalized, options.ttlMs || this.ttlMs);
    return normalized;
  }

  async convert(money, toCurrency, options = {}) {
    const source = Money.from(money);
    const quote = await this.quote(source.currency, toCurrency, options);
    const amount = Math.round(Number(source.amountMinor) * quote.rate * (10 ** (options.targetExponent ?? 2)) / (10 ** source.exponent));
    return { money: new Money(amount, quote.to, { exponent: options.targetExponent }), quote };
  }
}

export class StaticExchangeRateProvider {
  constructor(rates = {}) { this.rates = rates; }
  async quote(from, to) {
    const direct = this.rates[`${from}:${to}`] ?? this.rates[from]?.[to];
    if (!Number.isFinite(Number(direct))) throw new Error(`Static exchange rate ${from}:${to} is not configured.`);
    return { rate: Number(direct), quotedAt: new Date().toISOString() };
  }
}

export default ExchangeRateManager;
