'use strict';

const https = require('node:https');
const LegacyLogger = require('./LegacyLogger.cjs');

class LegacyPaymentProvider {
  constructor(apiKey, options = {}) {
    this.apiKey = apiKey;
    this.maxRetries = Number.isInteger(options.maxRetries) ? options.maxRetries : 0;
    this.initialDelay = Number.isFinite(options.initialDelay) ? options.initialDelay : 100;
    this.timeout = Number.isFinite(options.timeout || options.timeoutMs) ? Number(options.timeout || options.timeoutMs) : 30_000;
    this.maxResponseBytes = Number.isInteger(options.maxResponseBytes) ? options.maxResponseBytes : 2 * 1024 * 1024;
    this.rateLimiter = options.rateLimiter || null;
    this.agent = options.agent || new https.Agent({ keepAlive: true, maxSockets: options.maxSockets || 32, maxFreeSockets: options.maxFreeSockets || 8, minVersion: 'TLSv1.2' });
  }

  async _executeRequest(options, postData, operation, execution = {}) {
    const write = execution.write !== false;
    const retrySafe = execution.idempotent === true || Boolean(execution.idempotencyKey) || !write;
    const attempts = retrySafe ? this.maxRetries + 1 : 1;
    let delay = this.initialDelay;
    let lastError;
    for (let attempt = 1; attempt <= attempts; attempt++) {
      try {
        if (this.rateLimiter) await this.rateLimiter.acquire();
        const response = await this._makeRequest(options, postData, execution);
        LegacyLogger.logTransaction(operation, 'SUCCESS', { attempt, statusCode: response.__http?.statusCode });
        return response;
      } catch (error) {
        lastError = error;
        const retryable = attempt < attempts && this._isRecoverableError(error);
        LegacyLogger.logTransaction(operation, 'FAILURE', { attempt, code: error.code, statusCode: error.statusCode, retryable });
        if (!retryable) throw error;
        await new Promise((resolve) => setTimeout(resolve, Math.min(delay, 5_000)));
        delay = Math.min(delay * 2, 5_000);
      }
    }
    throw lastError;
  }

  _isRecoverableError(error) {
    return ['ECONNRESET', 'ETIMEDOUT', 'EAI_AGAIN', 'ECONNREFUSED', 'ENETUNREACH'].includes(error?.code)
      || error?.statusCode === 429
      || (error?.statusCode >= 500 && error?.statusCode < 600);
  }

  _makeRequest(options, postData, execution = {}) {
    if (typeof execution.transport === 'function') return execution.transport(options, postData, execution);
    return new Promise((resolve, reject) => {
      let settled = false;
      const finish = (error, value) => {
        if (settled) return;
        settled = true;
        if (error) reject(error); else resolve(value);
      };
      const req = https.request({ ...options, agent: options.agent || this.agent, minVersion: options.minVersion || 'TLSv1.2' }, (res) => {
        const chunks = [];
        let bytes = 0;
        res.on('data', (chunk) => {
          bytes += chunk.length;
          if (bytes > this.maxResponseBytes) {
            const error = Object.assign(new Error('Payment provider response too large.'), { code: 'PAYMENT_PROVIDER_RESPONSE_TOO_LARGE', statusCode: res.statusCode });
            res.destroy(error);
            req.destroy(error);
            finish(error);
            return;
          }
          chunks.push(chunk);
        });
        res.once('error', finish);
        res.once('end', () => {
          if (settled) return;
          const text = Buffer.concat(chunks, bytes).toString('utf8');
          let parsed;
          try { parsed = text ? JSON.parse(text) : {}; }
          catch (error) { finish(error); return; }
          Object.defineProperty(parsed, '__http', { value: { statusCode: res.statusCode, headers: res.headers }, enumerable: false, configurable: true });
          if (execution.allowHttpErrors === false && (res.statusCode < 200 || res.statusCode >= 300)) {
            const error = Object.assign(new Error(parsed?.error?.message || `HTTP status code ${res.statusCode}`), { statusCode: res.statusCode, response: parsed, retryable: res.statusCode === 429 || res.statusCode >= 500 });
            finish(error);
          } else finish(null, parsed);
        });
      });
      req.once('error', finish);
      req.setTimeout(execution.timeoutMs || this.timeout, () => {
        const error = Object.assign(new Error('Request timed out'), { code: 'ETIMEDOUT' });
        req.destroy(error);
      });
      if (execution.signal) {
        if (execution.signal.aborted) req.destroy(execution.signal.reason || Object.assign(new Error('Operation aborted.'), { code: 'ABORT_ERR' }));
        else execution.signal.addEventListener('abort', () => req.destroy(execution.signal.reason || Object.assign(new Error('Operation aborted.'), { code: 'ABORT_ERR' })), { once: true });
      }
      if (postData) req.write(postData);
      req.end();
    });
  }

  async processPayment() { throw new Error('processPayment must be implemented by provider'); }
  async createInvoice() { throw new Error('createInvoice must be implemented by provider'); }
  async billCustomer() { throw new Error('billCustomer must be implemented by provider'); }
  async close() { this.agent.destroy(); this.rateLimiter?.close?.(); }
}
module.exports = LegacyPaymentProvider;
