'use strict';
import { BaseReporter } from './BaseReporter.mjs';
import { formatDuration } from '../internal/duration.mjs';
export class DotReporter extends BaseReporter {
  constructor(options = {}) { super(options); this.count = 0; }
  onRunStart() { this.count = 0; }
  _dot(value) { this.write(value); if (++this.count % 80 === 0) this.write('\n'); }
  onTestPass() { this._dot(this.styler.green('.')); }
  onTestFail() { this._dot(this.styler.red('F')); }
  onTestSkip() { this._dot(this.styler.yellow('S')); }
  onTestTodo() { this._dot(this.styler.cyan('T')); }
  onRunComplete(summary) { this.write(`\n${summary.success ? this.styler.green('PASS') : this.styler.red('FAIL')} ${summary.tests.passed}/${summary.tests.total} ${formatDuration(summary.durationMs)}\n`); }
  onRunInterrupted(summary) { this.onRunComplete(summary); }
}
