'use strict';

// src/console/commands/EnvAuditCommand.js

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

export class EnvAuditCommand extends Command {
  signature = 'env:audit {file}';
  aliases = ['env:lint'];
  description = 'Audit an environment file for duplicates, conflicts, syntax, permissions, secrets, and policy violations.';

  async handle() {
    const flags = commandFlags(this);
    const file = String(envArgument(this, 'file', flags, 0, flagValue(flags, 'file', '.env')));
    const result = await envManager(this).audit(file, commonEnvOptions(flags));

    if (!this._jsonMode) printAudit(this, result);
    setExitCode(result.ok);
    return result;
  }
}

export default EnvAuditCommand;
