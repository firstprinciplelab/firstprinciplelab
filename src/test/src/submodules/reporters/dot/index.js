'use strict';
const { BaseReporter } = require('../base');

class DotReporter extends BaseReporter {
  onEvent(ev) {
    if (ev.kind === 'test:pass') { process.stdout.write('.'); }
    if (ev.kind === 'test:fail') { process.stdout.write('F'); }
  }
  onRunComplete(sum) {
    process.stdout.write('\n');
    console.log(`Passed: ${sum.passed}  Failed: ${sum.failed}  Skipped: ${sum.skipped}`);
  }
}
module.exports = { DotReporter };
