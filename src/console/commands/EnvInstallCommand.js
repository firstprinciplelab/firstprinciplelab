'use strict';

// src/console/commands/EnvInstallCommand.js

import { Command } from '../Command.js';
import { flagValue } from './LiveCommandSupport.js';
import {
  commandFlags,
  commonEnvOptions,
  envArgument,
  envManager,
} from './EnvCommandSupport.js';

export class EnvInstallCommand extends Command {
  signature = 'env:install {source}';
  aliases = ['env:apply'];
  description = 'Audit and atomically install an env file as .env with a timestamped backup and safe permissions.';

  async handle() {
    const flags = commandFlags(this);
    const source = String(envArgument(this, 'source', flags, 0, flagValue(flags, 'source', '.env.cleaned')));
    const result = await envManager(this).install(source, {
      ...commonEnvOptions(flags),
      target: flagValue(flags, 'target', '.env'),
    });

    if (!this._jsonMode) {
      this.section('RawNode Environment Install');
      this.line(`Source: ${result.source}`);
      this.line(`Target: ${result.target}`);
      this.line(`Mode: ${result.dryRun ? 'dry-run' : 'installed'}`);
      if (result.write.backup) this.line(`Backup: ${result.write.backup}`);
      if (result.reload) this.line(`Runtime reload: ${result.reload.ok ? 'ok' : 'failed'}`);
      this.success(result.dryRun ? 'Install plan validated; no files changed.' : 'Environment file installed atomically.');
    }
    return result;
  }
}

export default EnvInstallCommand;
