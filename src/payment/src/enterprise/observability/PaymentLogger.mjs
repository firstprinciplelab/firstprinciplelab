'use strict';

export class PaymentLogger {
  constructor(logger = console, options = {}) {
    this.logger = logger || console;
    this.redactor = options.redactor || null;
    this.prefix = options.prefix || 'payment';
  }

  debug(message, metadata) { return this.#write('debug', message, metadata); }
  info(message, metadata) { return this.#write('info', message, metadata); }
  warn(message, metadata) { return this.#write('warn', message, metadata); }
  error(message, metadata) { return this.#write('error', message, metadata); }

  #write(level, message, metadata) {
    const target = typeof this.logger?.[level] === 'function' ? this.logger[level].bind(this.logger) : this.logger?.log?.bind(this.logger);
    if (!target) return undefined;
    const safe = this.redactor?.redact ? this.redactor.redact(metadata) : metadata;
    return safe === undefined ? target(`[${this.prefix}] ${message}`) : target(`[${this.prefix}] ${message}`, safe);
  }
}

export default PaymentLogger;
