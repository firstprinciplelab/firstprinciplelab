'use strict';
import { Command } from '../Command.js';
export class ConsoleCacheCommand extends Command {
  signature = 'console:cache {--path=}';
  description = 'Compile the finalized command registry into an integrity-protected production manifest.';
  async handle() {
    const result = await this.app.resolve('console.manager').cacheManifest({ path: this.option('path') });
    if (!this._jsonMode) this.success(`Console manifest cached: ${result.file}`);
    return { file: result.file, integrityPath: result.integrityPath, hash: result.hash, commands: result.manifest.commandCount };
  }
}
export default ConsoleCacheCommand;
