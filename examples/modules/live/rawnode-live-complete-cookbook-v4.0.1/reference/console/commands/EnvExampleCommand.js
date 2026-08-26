'use strict';

// src/console/commands/EnvExampleCommand.js

import { Command } from '../Command.js';
import { flagOn, flagValue } from './LiveCommandSupport.js';
import {
  commandFlags,
  commonEnvOptions,
  envArgument,
  envManager,
} from './EnvCommandSupport.js';

export class EnvExampleCommand extends Command {
  signature = 'env:example {file}';
  aliases = ['env:example:generate'];
  description = 'Generate a shareable .env.example while preserving structure and replacing secret values safely.';

  async handle() {
    const flags = commandFlags(this);
    const file = String(envArgument(this, 'file', flags, 0, flagValue(flags, 'file', '.env')));
    const result = await envManager(this).createExample(file, {
      ...commonEnvOptions(flags),
      blankInternal: flagOn(flags, 'blank-internal'),
      output: flagValue(flags, 'output', flagValue(flags, 'out', '.env.example')),
    });

    if (!this._jsonMode) {
      this.section('RawNode Environment Example');
      this.line(`Source: ${result.source}`);
      this.line(`Output: ${result.output}`);
      this.line(`Keys: ${result.keys}`);
      if (result.sanitizedMalformedLines) this.line(`Sanitized malformed lines: ${result.sanitizedMalformedLines}`);
      if (result.write.backup) this.line(`Backup: ${result.write.backup}`);
      this.success(result.dryRun ? 'Example generation plan is valid.' : 'Safe environment example generated.');
    }
    return result;
  }
}

export default EnvExampleCommand;
