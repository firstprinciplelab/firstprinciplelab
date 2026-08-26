'use strict';

// src/console/commands/EnvVerifyCommand.js

import { Command } from '../Command.js';
import { flagOn, flagValue } from './LiveCommandSupport.js';
import {
  commandFlags,
  envArgument,
  envMigrationManager,
  numberFlag,
  setExitCode,
} from './EnvCommandSupport.js';

export class EnvVerifyCommand extends Command {
  signature = 'env:verify {original}';
  aliases = ['dotenv:verify', 'env:modular:verify'];
  description = 'Verify the active layered snapshot against the backed-up monolithic .env without printing values.';

  async handle() {
    const flags = commandFlags(this);
    const original = envArgument(this, 'original', flags, 0, flagValue(flags, 'original', undefined));
    const result = await envMigrationManager(this).verify({
      root: flagValue(flags, 'root', undefined),
      env: flagValue(flags, 'env', undefined),
      manifest: flagValue(flags, 'manifest', undefined),
      original: original == null || original === '' ? undefined : String(original),
      duplicatePolicy: flagValue(flags, 'duplicate-policy', undefined),
      allowOutside: flagOn(flags, 'allow-outside'),
      maxFileBytes: numberFlag(flags, 'max-file-bytes', numberFlag(flags, 'max-bytes', undefined)),
    });

    if (!this._jsonMode) {
      this.section('RawNode Modular Environment Verification');
      this.table([
        ['Field', 'Value'],
        ['Root', result.root],
        ['Environment', result.environment],
        ['Original', result.original],
        ['Manifest', result.manifest],
        ['Equivalent', result.equal ? 'yes' : 'no'],
        ['Missing keys', String(result.missing.length)],
        ['Extra keys', String(result.extra.length)],
        ['Changed keys', String(result.changed.length)],
        ['Unresolved references', String(result.unresolved.length)],
        ['Interpolation cycles', String(result.cycles.length)],
        ['Active sources', String(result.sourceCount)],
        ['Original snapshot', result.originalChecksumMatches ? 'matches' : 'mismatch'],
        ['Source file bytes', result.sourceFileChecksumMatches ? 'matches' : 'mismatch'],
        ['Source backup', result.sourceBackupFingerprintMatches ? 'intact' : 'changed'],
        ['Modular snapshot', result.modularChecksumMatches ? 'matches' : 'mismatch'],
        ['Secret permissions', result.secretFilePermissionsOk ? (result.secretFileMode || 'not present') : `${result.secretFileMode} (expected 0600)`],
      ]);
      result.ok
        ? this.success('The active modular environment is exactly equivalent and operationally safe.')
        : this.warning('The active modular environment failed one or more verification checks.');
    }

    setExitCode(result.ok);
    return result;
  }
}

export default EnvVerifyCommand;
