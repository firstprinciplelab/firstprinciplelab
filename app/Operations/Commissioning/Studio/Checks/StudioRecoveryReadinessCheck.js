'use strict';

import { access } from 'node:fs/promises';
import path from 'node:path';
import CommissioningCheck, { CHECK_STATUS } from '../../Contracts/CommissioningCheck.js';

export default class StudioRecoveryReadinessCheck extends CommissioningCheck {
  constructor() {
    super({
      id: 'studio.recovery-readiness',
      title: 'Studio backup and recovery readiness',
      description: 'Confirms backup, restore, migration, and acceptance evidence paths are available.',
      modes: ['preflight', 'acceptance', 'recovery'],
    });
  }

  async run({ config }) {
    const requiredFiles = [
      'scripts/institutional-backup.mjs',
      'scripts/institutional-restore.mjs',
      'database/migrations/20260827100000_create_first_principle_lab_studio_client_portal.js',
      'database/migrations/20260827101000_harden_first_principle_lab_studio_client_portal.js',
    ];
    const missing = [];
    for (const file of requiredFiles) {
      try { await access(path.join(config.root, file)); } catch { missing.push(file); }
    }
    const commandsConfigured = Boolean(config.commands.backup && config.commands.restore);
    const ok = !missing.length && commandsConfigured;
    return {
      status: ok ? CHECK_STATUS.PASS : CHECK_STATUS.FAIL,
      summary: ok
        ? 'Studio backup and isolated-restore tooling is present.'
        : 'Studio recovery tooling is incomplete.',
      evidence: { missing, commandsConfigured },
      recommendations: [
        ...missing.map((file) => `Restore required recovery artifact ${file}.`),
        ...(!commandsConfigured ? ['Configure backup and restore commands.'] : []),
      ],
    };
  }
}
