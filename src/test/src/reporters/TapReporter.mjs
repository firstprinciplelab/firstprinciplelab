'use strict';
import { BaseReporter } from './BaseReporter.mjs';
import { stripTerminalControls } from '../internal/escaping.mjs';
export class TapReporter extends BaseReporter {
  constructor(options = {}) { super(options); this.index = 0; this.total = 0; }
  onRunStart() { this.index = 0; this.total = 0; this.write('TAP version 13\n'); }
  onTestPass(payload) { this.write(`ok ${++this.index} - ${stripTerminalControls(payload.path.join(' > '))}\n`); }
  onTestSkip(payload) { this.write(`ok ${++this.index} - ${stripTerminalControls(payload.path.join(' > '))} # SKIP\n`); }
  onTestTodo(payload) { this.write(`not ok ${++this.index} - ${stripTerminalControls(payload.path.join(' > '))} # TODO\n`); }
  onTestFail(payload) {
    this.write(`not ok ${++this.index} - ${stripTerminalControls(payload.path.join(' > '))}\n`);
    this.write('  ---\n');
    this.write(`  message: ${JSON.stringify(this.sanitize(payload.error?.message || 'failure'))}\n`);
    if (payload.error?.stack) this.write(`  stack: ${JSON.stringify(stripTerminalControls(this.sanitize(payload.error.stack)))}\n`);
    this.write('  ...\n');
  }
  onRunComplete() { this.write(`1..${this.index}\n`); }
  onRunInterrupted() { this.onRunComplete(); }
}
