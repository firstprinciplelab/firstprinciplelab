'use strict';
class Logger {
  constructor(options = {}) { this.logFile = options.logFile || null; this.silent = options.silent === true; this.console = options.console || console; }
  _write(level, message, context) { if (this.silent) return; const suffix = context && Object.keys(context).length ? ` ${JSON.stringify(context)}` : ''; const method = level === 'error' ? 'error' : level === 'warn' ? 'warn' : 'log'; this.console[method](`[${level.toUpperCase()} ${new Date().toISOString()}] ${message}${suffix}`); }
  log(message, context) { this._write('log', message, context); } info(message, context) { this._write('info', message, context); } warn(message, context) { this._write('warn', message, context); } error(message, context) { this._write('error', message, context); } debug(message, context) { this._write('debug', message, context); }
}
module.exports = Logger;
