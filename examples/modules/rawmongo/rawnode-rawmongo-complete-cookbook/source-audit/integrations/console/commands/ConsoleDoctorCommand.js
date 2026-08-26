'use strict';
import { Command } from '../Command.js';
export class ConsoleDoctorCommand extends Command {
  signature = 'console:doctor';
  description = 'Inspect console lifecycle, registry integrity, configuration, metrics, audit, and command availability.';
  async handle() {
    const manager = this.app.resolve('console.manager');
    const health = manager.health();
    const report = {
      ok: health.ok,
      checkedAt: new Date().toISOString(),
      health,
      registry: manager.check({ validateBindings: true }),
      configuration: {
        profile: this.app.resolve('console.configuration').get('profile'),
        environment: this.app.resolve('console.configuration').get('env'),
        discovery: this.app.resolve('console.configuration').get('discover'),
      },
    };
    if (!this._jsonMode) {
      this.section('RawNode Console doctor');
      this.table([['Check', 'Value'], ['Healthy', report.ok ? 'yes' : 'no'], ['Profile', report.configuration.profile], ['Environment', report.configuration.environment], ['Commands', health.commandCount], ['Registry state', health.registry.state]]);
      report.ok ? this.success('Console is healthy.') : this.error('Console is degraded. Run command:check for details.');
    }
    return { ...report, exitCode: report.ok ? 0 : 6 };
  }
}
export default ConsoleDoctorCommand;
