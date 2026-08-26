'use strict';

import { Command } from '../Command.js';

export class RecipeRunCommand extends Command {
  constructor(app) { super(app); this.signature = 'recipe:run {name} {--no-rollback}'; this.description = 'Run a registered RawNode operational recipe with rollback.'; }
  async handle() {
    return await this.app.resolve('console.recipe-runner').run(this.argument('name'), {
      signal: this.signal(),
      tenant: this.context()?.tenant,
      correlationId: this.context()?.correlationId,
      rollback: this.option('rollback', true) !== false,
      throw: false,
      context: this.context(),
    });
  }
}
export default RecipeRunCommand;
