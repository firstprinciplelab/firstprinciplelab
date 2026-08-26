'use strict';
class ExchangeRateService {
  constructor(provider) { this.provider = provider; }
  async getExchangeRate(fromCurrency, toCurrency) { if (!this.provider || typeof this.provider.quote !== 'function') throw new Error('ExchangeRateService requires an explicit quote provider.'); const quote = await this.provider.quote(String(fromCurrency).toUpperCase(), String(toCurrency).toUpperCase()); return Number(quote.rate ?? quote); }
}
module.exports = ExchangeRateService;
