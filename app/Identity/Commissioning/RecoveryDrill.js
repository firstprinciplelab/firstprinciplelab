'use strict';

import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { performance } from 'node:perf_hooks';

async function importFile(specifier, root) {
  const resolved = path.isAbsolute(specifier) ? specifier : path.resolve(root, specifier);
  return import(pathToFileURL(resolved).href);
}

function selectFunction(namespace, names) {
  for (const name of names) {
    if (typeof namespace?.[name] === 'function') return namespace[name];
  }
  return null;
}

export default class RecoveryDrill {
  constructor({
    root = process.cwd(),
    backupFile = '',
    restoreContextModule = '',
    required = false,
  } = {}) {
    this.root = root;
    this.backupFile = backupFile;
    this.restoreContextModule = restoreContextModule;
    this.required = required;
  }

  async run({ report }) {
    const started = performance.now();

    if (!this.backupFile || !this.restoreContextModule) {
      return report.blocked(
        'recovery.restore',
        'Isolated backup and restore proof',
        'FPL_COMMISSIONING_BACKUP_FILE and FPL_COMMISSIONING_RESTORE_CONTEXT_MODULE are required.',
        null,
        this.required,
        Math.round((performance.now() - started) * 100) / 100,
      );
    }

    const backup = path.resolve(this.root, this.backupFile);
    const stat = await fs.stat(backup);
    const contextNamespace = await importFile(this.restoreContextModule, this.root);
    const contextFactory = selectFunction(contextNamespace, [
      'createInstitutionalContext',
      'context',
      'default',
    ]);

    if (!contextFactory) {
      return report.fail(
        'recovery.restore',
        'Isolated backup and restore proof',
        'The restore context module does not export a callable context factory.',
        { restoreContextModule: this.restoreContextModule },
        this.required,
        Math.round((performance.now() - started) * 100) / 100,
      );
    }

    const context = await contextFactory({ root: this.root, recoveryDrill: true });
    const service = context?.backupService || context?.recovery || context?.runtime?.backupService;

    if (!service || typeof service.restore !== 'function') {
      return report.fail(
        'recovery.restore',
        'Isolated backup and restore proof',
        'The isolated restore context does not expose a backup service with restore().',
        { restoreContextModule: this.restoreContextModule },
        this.required,
        Math.round((performance.now() - started) * 100) / 100,
      );
    }

    const result = await service.restore(backup, {
      allowNonEmpty: false,
      verify: true,
      commissioning: true,
    });

    return report.pass(
      'recovery.restore',
      'Isolated backup and restore proof',
      'The institutional backup was integrity-verified and restored into the isolated recovery authority.',
      {
        backup,
        bytes: stat.size,
        result: result || null,
      },
      this.required,
      Math.round((performance.now() - started) * 100) / 100,
    );
  }
}
