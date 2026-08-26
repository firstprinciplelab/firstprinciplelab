'use strict';
const { BaseReporter } = require('../base');

class SpecReporter extends BaseReporter {
  constructor() { super(); this.currentSuite = null; }
  onRunStart(m) { console.log(`[rnt] ${m.total} tests (seed=${m.seed}, concurrency=${m.concurrency})`); }
  onEvent(ev) {
    if (ev.kind === 'suite:start') { this.currentSuite = ev.name; console.log(`\n${ev.name}`); }
    if (ev.kind === 'test:pass') { console.log(`  ✓ ${ev.name} (${ev.duration}ms)`); }
    if (ev.kind === 'test:fail') {
      console.log(`  ✗ ${ev.name} (${ev.duration}ms)`);
      if (ev.error && ev.error.stack) { console.log('    ' + ev.error.stack.split('\n').join('\n    ')); }
      else if (ev.error && ev.error.message) { console.log('    ' + ev.error.message); }
    }
  }
  onRunComplete(sum) {
    console.log(`\nSummary: passed=${sum.passed}, failed=${sum.failed}, skipped=${sum.skipped}`);
  }
}
module.exports = { SpecReporter };
