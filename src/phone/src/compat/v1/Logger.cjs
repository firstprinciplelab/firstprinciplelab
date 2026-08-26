
'use strict';
class Logger {
  constructor(options = {}) { this.logFile = options.logFile || null; this.target = options.target || console; }
  log(message, metadata) { try { this.target.log(`[LOG ${new Date().toISOString()}] ${message}`, ...(metadata === undefined ? [] : [metadata])); } catch {} }
  info(message, metadata) { return this.log(message, metadata); }
  warn(message, metadata) { try { (this.target.warn || this.target.log).call(this.target, `[WARN ${new Date().toISOString()}] ${message}`, ...(metadata === undefined ? [] : [metadata])); } catch {} }
  error(message, metadata) { try { (this.target.error || this.target.log).call(this.target, `[ERROR ${new Date().toISOString()}] ${message}`, ...(metadata === undefined ? [] : [metadata])); } catch {} }
  debug(message, metadata) { try { (this.target.debug || this.target.log).call(this.target, `[DEBUG ${new Date().toISOString()}] ${message}`, ...(metadata === undefined ? [] : [metadata])); } catch {} }
}
module.exports = Logger;
