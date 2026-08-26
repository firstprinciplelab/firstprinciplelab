'use strict';

export class BaseReporter {
  constructor(options = {}) {
    this.options = options;
    this.stream = options.stream || process.stdout;
    this.errorStream = options.errorStream || process.stderr;
    this.styler = options.styler;
    this.redact = typeof options.redact === 'function' ? options.redact : (value) => value;
  }
  sanitize(value) { return this.redact(value); }
  write(value) { this.stream.write(String(value)); }
  writeError(value) { this.errorStream.write(String(value)); }
  async handle(event) {
    const method = `on${event.type.split(':').map((part) => part[0].toUpperCase() + part.slice(1)).join('')}`;
    if (typeof this[method] === 'function') return this[method](event.payload, event);
  }
  async dispose() {}
}
