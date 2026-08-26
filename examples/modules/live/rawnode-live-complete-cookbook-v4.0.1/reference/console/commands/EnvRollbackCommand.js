'use strict';

// src/console/commands/EnvRollbackCommand.js

import { Command } from '../Command.js';
import { flagOn, flagValue } from './LiveCommandSupport.js';
import {
  commandFlags,
  envMigrationManager,
  setExitCode,
} from './EnvCommandSupport.js';

export class EnvRollbackCommand extends Command {
  signature = 'env:rollback';
  aliases = ['dotenv:rollback', 'env:modular:rollback'];
  description = 'Preview or apply an atomic rollback of the latest modular environment migration.';

  async handle() {
    const flags = commandFlags(this);
    const apply = flagOn(flags, 'apply');
    const result = await envMigrationManager(this).rollback({
      root: flagValue(flags, 'root', undefined),
      manifest: flagValue(flags, 'manifest', undefined),
      apply,
      allowSymlink: flagOn(flags, 'follow-symlink', 'allow-symlink'),
      reload: flagOn(flags, 'reload'),
    });

    if (!this._jsonMode) {
      this.section('RawNode Modular Environment Rollback');
      this.table([
        ['Field', 'Value'],
        ['Mode', result.mode],
        ['Root', result.root],
        ['Manifest', result.manifest],
        ['Backup', result.backupRoot],
        ['Installed at', result.installedAt || 'unknown'],
        ['Targets', String(result.targets.length)],
        ['Restore existing', String(result.targets.filter((item) => item.restore).length)],
        ['Remove newly created', String(result.targets.filter((item) => item.remove).length)],
        ['Changed since install', String(result.targets.filter((item) => item.changedSinceInstall).length)],
      ]);

      if (result.mode === 'dry-run') {
        this.success('Rollback plan validated; no application files were changed.');
        this.line('Apply with: node raw env:rollback --apply');
      } else {
        this.line(`Pre-rollback safety backup: ${result.rollbackSafetyRoot}`);
        this.line(`Archived manifest: ${result.archivedManifest}`);
        this.line(`Restoration verification: ${result.restorationVerified ? 'passed' : 'failed'}`);
        if (result.reload) this.line(`Runtime reload: ${result.reload.ok ? 'ok' : 'failed'}`);
        this.success('The monolithic environment and every pre-migration target were restored.');
      }
    }

    setExitCode(result.ok);
    return result;
  }
}

export default EnvRollbackCommand;
