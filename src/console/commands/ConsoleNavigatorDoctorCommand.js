'use strict';

import { Command } from '../Command.js';

export class ConsoleNavigatorDoctorCommand extends Command {
  signature = 'console:navigator:doctor';
  description = 'Inspect recursive navigation, TTY safety, command-tree integrity, and lifecycle ownership.';

  async handle() {
    const navigator = this.app.resolve('console.navigator');
    const report = {
      ...navigator.doctor(this.io()),
      checkedAt: new Date().toISOString(),
    };
    if (!this.io()?.machine) {
      this.section('RawNode Console Navigator doctor');
      this.table([
        ['Check', 'Value'],
        ['Healthy', report.ok ? 'yes' : 'no'],
        ['Enabled', report.enabled ? 'yes' : 'no'],
        ['Commands', report.commandCount],
        ['Namespaces', report.namespaceCount],
        ['Input TTY', report.inputTTY ? 'yes' : 'no'],
        ['Output TTY', report.outputTTY ? 'yes' : 'no'],
        ['Interactive now', report.interactive ? 'yes' : 'no'],
        ['Transport ownership', report.lifecycle.allowTransportStart ? 'allowed' : 'denied'],
        ['Background ownership', report.lifecycle.allowBackgroundStart ? 'allowed' : 'denied'],
      ]);
      report.ok ? this.success('Console Navigator is healthy.') : this.error('Console Navigator is degraded.');
    }
    return { ...report, exitCode: report.ok ? 0 : 6 };
  }
}

export default ConsoleNavigatorDoctorCommand;
