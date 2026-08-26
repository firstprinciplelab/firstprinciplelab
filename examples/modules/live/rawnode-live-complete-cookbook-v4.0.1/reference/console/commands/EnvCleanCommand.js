'use strict';

// src/console/commands/EnvCleanCommand.js

import { Command } from '../Command.js';
import { flagOn, flagValue } from './LiveCommandSupport.js';
import {
  boolFlag,
  commandFlags,
  commonEnvOptions,
  envArgument,
  envManager,
  setExitCode,
} from './EnvCommandSupport.js';

export class EnvCleanCommand extends Command {
  signature = 'env:clean {file}';
  aliases = ['env:dedupe', 'env:fix'];
  description = 'Create a cleaned env file or safely rewrite it in place with duplicate removal and hash-value repair.';

  async handle() {
    const flags = commandFlags(this);
    const file = String(envArgument(this, 'file', flags, 0, flagValue(flags, 'file', '.env')));
    const options = {
      ...commonEnvOptions(flags),
      compact: flagOn(flags, 'compact'),
      fixHashValues: flagOn(flags, 'no-fix-hash')
        ? false
        : (String(flagValue(flags, 'fix-hash', 'certain')).toLowerCase() === 'all' ? 'all' : true),
      keepBom: boolFlag(flags, 'keep-bom', false),
      maxBlankLines: Number(flagValue(flags, 'max-blank-lines', 2)),
      output: flagValue(flags, 'output', flagValue(flags, 'out', undefined)),
      write: flagOn(flags, 'write', 'in-place'),
    };

    const result = await envManager(this).clean(file, options);
    if (!this._jsonMode) {
      this.section('RawNode Environment Cleanup');
      this.line(`Source: ${result.source}`);
      this.line(`Output: ${result.output}`);
      this.line(`Mode: ${result.dryRun ? 'dry-run' : 'write'}`);
      this.line(`Removed duplicate assignments: ${result.changes.removedDuplicates}`);
      this.line(`Quoted hash-prefixed values: ${result.changes.fixedHashValues}`);
      if (result.write.backup) this.line(`Backup: ${result.write.backup}`);
      result.ok
        ? this.success(result.dryRun ? 'Cleanup plan is valid.' : 'Clean environment file written successfully.')
        : this.warning('Cleanup completed, but the resulting file still has audit failures.');
    }
    setExitCode(result.ok);
    return result;
  }
}

export default EnvCleanCommand;
