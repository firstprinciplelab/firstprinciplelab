
'use strict';

import { Redactor } from '../security/Redactor.mjs';

function targetMethod(target, level) {
  if (!target) return null;
  if (typeof target[level] === 'function') return target[level].bind(target);
  if (level === 'info' && typeof target.log === 'function') return target.log.bind(target);
  if (typeof target.log === 'function') return target.log.bind(target);
  return null;
}

export class PhoneLogger {
  constructor(options = {}) {
    this.target = options.logger || options.target || console;
    this.enabled = options.enabled !== false;
    this.redactor = options.redactor || new Redactor(options.redaction || {});
    this.redact = options.redact === true;
    this.context = Object.freeze({ ...(options.context || {}) });
  }

  child(context = {}) {
    return new PhoneLogger({ target: this.target, enabled: this.enabled, redactor: this.redactor, redact: this.redact, context: { ...this.context, ...context } });
  }

  _write(level, message, metadata = undefined) {
    if (!this.enabled) return;
    const method = targetMethod(this.target, level);
    if (!method) return;
    const meta = metadata == null ? this.context : { ...this.context, ...metadata };
    const safe = this.redact ? this.redactor.redact(meta) : meta;
    try {
      if (safe && Object.keys(safe).length) method(`[phone] ${message}`, safe);
      else method(`[phone] ${message}`);
    } catch {
      // Logging must never affect delivery.
    }
  }

  log(message, metadata) { this._write('info', message, metadata); }
  info(message, metadata) { this._write('info', message, metadata); }
  warn(message, metadata) { this._write('warn', message, metadata); }
  error(message, metadata) { this._write('error', message, metadata); }
  debug(message, metadata) { this._write('debug', message, metadata); }
}

export default PhoneLogger;
