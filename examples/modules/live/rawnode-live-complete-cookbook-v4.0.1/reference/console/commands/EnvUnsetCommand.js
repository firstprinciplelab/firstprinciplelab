'use strict';

// src/console/commands/EnvUnsetCommand.js

import { Command } from '../Command.js';
import { flagOn, flagValue } from './LiveCommandSupport.js';
import {
  commandFlags,
  commonEnvOptions,
  envArgument,
  envManager,
} from './EnvCommandSupport.js';

export class EnvUnsetCommand extends Command {
  signature = 'env:unset {key} {file}';
  aliases = ['env:remove'];
  description = 'Atomically remove every occurrence of an env key, with backup and optional runtime reload.';

  async handle() {
    const flags = commandFlags(this);
    const key = String(envArgument(this, 'key', flags, 0, flagValue(flags, 'key', ''))).trim();
    const file = String(envArgument(this, 'file', flags, 1, flagValue(flags, 'file', '.env')));
    if (!key) throw new Error('Usage: raw env:unset KEY [file]');

    const result = await envManager(this).unset(key, file, {
      ...commonEnvOptions(flags),
      ignoreMissing: flagOn(flags, 'ignore-missing'),
    });

    if (!this._jsonMode) {
      this.section('RawNode Environment Unset');
      this.line(`File: ${result.file}`);
      this.line(`Key: ${result.key}`);
      this.line(`Occurrences removed: ${result.removed}`);
      this.line(`Mode: ${result.dryRun ? 'dry-run' : 'written'}`);
      if (result.write.backup) this.line(`Backup: ${result.write.backup}`);
      this.success(result.dryRun ? 'Removal plan validated.' : 'Environment key removed atomically.');
    }
    return result;
  }
}

export default EnvUnsetCommand;
