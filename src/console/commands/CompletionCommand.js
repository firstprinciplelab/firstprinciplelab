'use strict';
import { Command } from '../Command.js';
import { CompletionGenerator } from '../completion/CompletionGenerator.js';
export class CompletionCommand extends Command {
  signature = 'completion {shell?} {--executable=}';
  description = 'Generate Bash, Zsh, Fish, or PowerShell completion from the finalized command registry.';
  async handle() {
    const shell = this.argument('shell', 'bash');
    const script = new CompletionGenerator(this.app.resolve('console.registry')).generate(shell, { executable: this.option('executable', 'raw') });
    if (!this._jsonMode) this.line(script.trimEnd());
    return { shell, script };
  }
}
export default CompletionCommand;
