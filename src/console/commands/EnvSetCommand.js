'use strict';

// src/console/commands/EnvSetCommand.js

import { Command } from '../Command.js';
import { flagOn, flagValue } from './LiveCommandSupport.js';
import {
  commandFlags,
  commonEnvOptions,
  envArgument,
  envManager,
  readStdin,
} from './EnvCommandSupport.js';

export class EnvSetCommand extends Command {
  signature = 'env:set {key} {value} {file}';
  description = 'Atomically set an env key, remove duplicate occurrences, back up the file, and optionally reload runtime config.';

  async handle() {
    const flags = commandFlags(this);
    const key = String(envArgument(this, 'key', flags, 0, flagValue(flags, 'key', ''))).trim();
    let value = envArgument(this, 'value', flags, 1, undefined);
    const file = String(envArgument(this, 'file', flags, 2, flagValue(flags, 'file', '.env')));
    if (flagOn(flags, 'stdin')) value = await readStdin({ maxBytes: Number(flagValue(flags, 'stdin-max-bytes', 1024 * 1024)) });
    if (value === undefined) value = flagValue(flags, 'value', undefined);
    if (!key) throw new Error('Usage: raw env:set KEY VALUE [file]');
    if (value === undefined) throw new Error('Environment value is required, or pass --stdin.');

    const result = await envManager(this).set(key, value, file, {
      ...commonEnvOptions(flags),
      create: !flagOn(flags, 'no-create'),
      dedupe: !flagOn(flags, 'keep-duplicates'),
    });

    if (!this._jsonMode) {
      this.section('RawNode Environment Set');
      this.line(`File: ${result.file}`);
      this.line(`Key: ${result.key}`);
      this.line(`Value: ${result.value}${result.redacted ? ' (redacted)' : ''}`);
      this.line(`Mode: ${result.dryRun ? 'dry-run' : 'written'}`);
      if (result.write.backup) this.line(`Backup: ${result.write.backup}`);
      this.success(result.dryRun ? 'Mutation plan validated.' : 'Environment value updated atomically.');
    }
    return result;
  }
}

export default EnvSetCommand;
