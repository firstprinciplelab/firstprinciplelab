'use strict';

import { Command } from '../Command.js';

export class TenantRunCommand extends Command {
  constructor(app) {
    super(app);
    this.signature = 'tenant:run {command} {tenant+} {--continue-on-error}';
    this.description = 'Run one registered command across multiple tenants with bounded concurrency.';
  }

  async handle() {
    const command = this.argument('command');
    const tenants = this.argument('tenant', []);
    return await this.app.resolve('console.tenant-runner').run(command, tenants, [], {
      signal: this.signal(),
      correlationId: this.context()?.correlationId,
      continueOnError: this.hasOption('continue-on-error'),
    });
  }
}
export default TenantRunCommand;
