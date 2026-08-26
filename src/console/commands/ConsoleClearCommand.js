'use strict';
import { rm } from 'node:fs/promises';
import { Command } from '../Command.js';

export class ConsoleClearCommand extends Command {
  boot = 'none';
  signature = 'console:clear';
  description = 'Remove compiled console manifests and integrity metadata.';

  async handle() {
    const configuration = this.app.resolve('console.configuration');
    const files = Array.from(new Set([
      configuration.get('manifest.path'),
      configuration.get('manifest.integrityPath'),
    ].filter(Boolean)));
    for (const file of files) await rm(file, { force: true });
    if (!this._jsonMode) this.success('Console manifest cache cleared.');
    return { cleared: files };
  }
}
export default ConsoleClearCommand;
