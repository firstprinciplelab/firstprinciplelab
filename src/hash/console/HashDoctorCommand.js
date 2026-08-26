'use strict';

export class HashDoctorCommand {
  constructor(appOrManager = null) {
    this.app = appOrManager?.resolve ? appOrManager : null;
    this.manager = this.app ? null : appOrManager;
    this.signature = 'hash:doctor {--json}';
    this.description = 'Validate RawNode Hash policy, runtime capabilities, keyring, workers, and self-tests.';
  }

  async handle(_args = [], options = {}) {
    const manager = this.manager || this.app?.resolve?.('hash.manager') || this.app?.resolve?.('hash');
    if (!manager) throw new Error('hash.manager is not available');
    const report = await manager.doctor();
    const json = options.json === true || options['--json'] === true;
    const output = json ? JSON.stringify(report, null, 2) : formatDoctor(report);
    const writer = this.app?.resolve?.('console.output');
    if (writer?.write) writer.write(`${output}\n`);
    else process.stdout.write(`${output}\n`);
    return report.ok ? 0 : 2;
  }
}

function formatDoctor(report) {
  const lines = [
    `RawNode Hash: ${report.ok ? 'healthy' : 'attention required'}`,
    `Profile: ${report.profile}`,
    `Node: ${report.capabilities.node}`,
    `Password algorithms: ${report.capabilities.algorithms.password.join(', ')}`,
    `Pepper configured: ${report.keyring.configured ? 'yes' : 'no'}`,
    `Scheduler: ${report.scheduler.active} active / ${report.scheduler.queued} queued`,
    `Self-test: ${report.selfTest?.ok ? 'passed' : 'failed'}`,
  ];
  for (const finding of report.findings || report.problems || []) lines.push(`[${finding.severity}] ${finding.code}`);
  return lines.join('\n');
}

export default HashDoctorCommand;
