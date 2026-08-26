'use strict';

// src/console/commands/EnvDoctorCommand.js

import { Command } from '../Command.js';
import { flagValue } from './LiveCommandSupport.js';
import {
  commandFlags,
  commonEnvOptions,
  envArgument,
  envManager,
  printAudit,
  setExitCode,
} from './EnvCommandSupport.js';

export class EnvDoctorCommand extends Command {
  signature = 'env:doctor {file}';
  description = 'Run the complete env audit plus Dotenv provider health and runtime/file drift checks.';

  async handle() {
    const flags = commandFlags(this);
    const file = String(envArgument(this, 'file', flags, 0, flagValue(flags, 'file', '.env')));
    const result = await envManager(this).doctor(file, commonEnvOptions(flags));

    if (!this._jsonMode) {
      printAudit(this, result.audit);
      this.section('Dotenv Runtime');
      if (result.provider) {
        this.table([
          ['Field', 'Value'],
          ['Status', result.provider.status || 'unknown'],
          ['Healthy', result.provider.ok ? 'yes' : 'no'],
          ['Loaded', result.provider.loaded ? 'yes' : 'no'],
          ['Environment', result.provider.env || 'unknown'],
          ['Watcher', result.provider.watcher ? 'active' : 'inactive'],
          ['Runtime drift keys', String(result.runtimeDrift.count)],
        ]);
      } else {
        this.warning('DotenvServiceProvider is not resolved; file audit still completed.');
        this.line(`Runtime drift keys: ${result.runtimeDrift.count}`);
      }
      result.ok ? this.success('Environment subsystem is healthy.') : this.warning('Environment subsystem needs attention.');
    }

    setExitCode(result.ok);
    return result;
  }
}

export default EnvDoctorCommand;
