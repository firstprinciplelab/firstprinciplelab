'use strict';

// src/console/commands/EnvModularizeCommand.js

import { Command } from '../Command.js';
import { flagOn, flagValue } from './LiveCommandSupport.js';
import {
  commandFlags,
  envArgument,
  envMigrationManager,
  numberFlag,
  setExitCode,
} from './EnvCommandSupport.js';

export class EnvModularizeCommand extends Command {
  signature = 'env:modularize {source}';
  aliases = ['env:migrate', 'dotenv:modularize'];
  description = 'Plan or apply a verified monolithic-to-layered .env migration with backups and atomic rollback.';

  async handle() {
    const flags = commandFlags(this);
    const source = String(envArgument(this, 'source', flags, 0, flagValue(flags, 'source', '.env')));
    const apply = flagOn(flags, 'apply');
    const result = await envMigrationManager(this).modularize(source, {
      root: flagValue(flags, 'root', undefined),
      env: flagValue(flags, 'env', undefined),
      apply,
      allowOutside: flagOn(flags, 'allow-outside'),
      allowSymlink: flagOn(flags, 'follow-symlink', 'allow-symlink'),
      duplicatePolicy: String(flagValue(flags, 'duplicate-policy', 'error') || 'error').toLowerCase(),
      force: flagOn(flags, 'force', 'f'),
      maxFileBytes: numberFlag(flags, 'max-file-bytes', numberFlag(flags, 'max-bytes', undefined)),
      reload: flagOn(flags, 'reload'),
      replaceManifest: flagOn(flags, 'replace-manifest'),
      secretMode: flagValue(flags, 'secret-mode', '0600'),
    });

    if (!this._jsonMode) {
      this.section('RawNode Modular Environment Migration');
      this.table([
        ['Field', 'Value'],
        ['Mode', result.mode],
        ['Root', result.root],
        ['Source', result.source],
        ['Environment', result.environment],
        ['Assignments', String(result.assignments)],
        ['Bootstrap keys', String(result.bootstrapKeys)],
        ['Secret keys', String(result.secretKeys)],
        ['Active fragments', String(result.fragments)],
        ['Equivalent', result.equivalence.equal ? 'yes' : 'no'],
        ['Missing keys', String(result.equivalence.missing.length)],
        ['Extra keys', String(result.equivalence.extra.length)],
        ['Changed keys', String(result.equivalence.changed.length)],
        ['Unresolved references', String(result.equivalence.unresolved.length)],
        ['Interpolation cycles', String(result.equivalence.cycles.length)],
      ]);

      if (result.mode === 'dry-run') {
        if (result.ok) {
          this.success('Migration plan is exactly equivalent; no application files were changed.');
          this.line('Apply with: node raw env:modularize --apply');
        } else {
          this.warning('Migration plan contains drift. Apply is blocked until every mismatch is corrected.');
        }
      } else {
        this.line(`Backup: ${result.backupRoot}`);
        this.line(`Manifest: ${result.manifest}`);
        if (result.reload) this.line(`Runtime reload: ${result.reload.ok ? 'ok' : 'failed'}`);
        this.success('The modular environment was installed and verified atomically.');
        this.line('Verify again with: node raw env:verify');
        this.line('Preview rollback with: node raw env:rollback');
      }
    }

    setExitCode(result.ok);
    return result;
  }
}

export default EnvModularizeCommand;
