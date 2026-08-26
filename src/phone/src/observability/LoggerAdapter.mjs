'use strict';

import { Redactor } from './Redactor.mjs';

export class LoggerAdapter {
  constructor(logger = null, options = {}) { this.logger = logger || null; this.redactor = options.redactor || new Redactor(); }
  write(level, message, context = {}) {
    const data = this.redactor.redact(context);
    try {
      if (typeof this.logger?.[level] === 'function') return this.logger[level](message, data);
      if (typeof this.logger?.log === 'function') return this.logger.log(message, data);
      if (this.logger === console || this.logger == null) return undefined;
    } catch { return undefined; }
  }
  debug(message, context) { return this.write('debug', message, context); }
  info(message, context) { return this.write('info', message, context); }
  warn(message, context) { return this.write('warn', message, context); }
  error(message, context) { return this.write('error', message, context); }
}
export default LoggerAdapter;
