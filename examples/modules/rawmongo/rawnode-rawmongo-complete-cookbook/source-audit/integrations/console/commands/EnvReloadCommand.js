'use strict';

// src/console/commands/EnvReloadCommand.js

import { Command } from '../Command.js';
import { flagValue } from './LiveCommandSupport.js';
import {
  commandFlags,
  commonEnvOptions,
  envArgument,
  envManager,
} from './EnvCommandSupport.js';

export class EnvReloadCommand extends Command {
  signature = 'env:reload {file}';
  description = 'Reload the active Dotenv provider snapshot, or fall back to a direct RawNode Dotenv reload.';

  async handle() {
    const flags = commandFlags(this);
    const file = String(envArgument(this, 'file', flags, 0, flagValue(flags, 'file', '.env')));
    const result = await envManager(this).reload({
      ...commonEnvOptions(flags),
      file,
      reason: 'console:env:reload',
      override: true,
    });

    if (!this._jsonMode) {
      this.section('RawNode Environment Reload');
      this.line(`Provider: ${result.provider}`);
      this.success('Runtime environment snapshot reloaded.');
    }
    return result;
  }
}

export default EnvReloadCommand;
