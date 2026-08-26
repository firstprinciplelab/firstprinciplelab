"use strict";

const { Redactor } = require('./Redactor.cjs');

class Logger {
  constructor(options = {}) {
    this.console = options.console || console;
    this.level = options.level || 'info';
    this.context = options.context || {};
    this.redactor = options.redactor || new Redactor({ enabled: options.redact !== false });
    this.sink = typeof options.sink === 'function' ? options.sink : null;
  }

  child(context = {}) { return new Logger({ console: this.console, level: this.level, context: { ...this.context, ...context }, redactor: this.redactor, sink: this.sink }); }
  log(message, context) { return this.info(message, context); }
  debug(message, context) { return this._write('debug', message, context); }
  info(message, context) { return this._write('info', message, context); }
  warn(message, context) { return this._write('warn', message, context); }
  error(message, context) { return this._write('error', message, context); }

  _write(level, message, context = undefined) {
    const entry = {
      timestamp: new Date().toISOString(),
      level,
      message: String(message),
      context: this.redactor.redact({ ...this.context, ...(context || {}) }),
    };
    if (this.sink) {
      try { return this.sink(entry); } catch {}
    }
    const method = this.console?.[level] || this.console?.log;
    if (typeof method === 'function') method.call(this.console, `[rawnode-phone] ${entry.message}`, entry.context);
    return entry;
  }
}

function normalizeLogger(logger, options = {}) {
  if (!logger) return new Logger(options);
  if (logger instanceof Logger) return logger;
  const fallback = new Logger(options);
  return {
    log: typeof logger.log === 'function' ? logger.log.bind(logger) : fallback.log.bind(fallback),
    debug: typeof logger.debug === 'function' ? logger.debug.bind(logger) : fallback.debug.bind(fallback),
    info: typeof logger.info === 'function' ? logger.info.bind(logger) : (typeof logger.log === 'function' ? logger.log.bind(logger) : fallback.info.bind(fallback)),
    warn: typeof logger.warn === 'function' ? logger.warn.bind(logger) : fallback.warn.bind(fallback),
    error: typeof logger.error === 'function' ? logger.error.bind(logger) : fallback.error.bind(fallback),
    child: typeof logger.child === 'function' ? logger.child.bind(logger) : () => normalizeLogger(logger, options),
  };
}

module.exports = { Logger, normalizeLogger };
