'use strict';

import { Command } from '../Command.js';

export class RecipeListCommand extends Command {
  constructor(app) { super(app); this.signature = 'recipe:list'; this.description = 'List registered RawNode operational recipes.'; }
  async handle() {
    const recipes = this.app.resolve('console.recipes').list();
    if (!this.io()?.machine) this.table([['Recipe', 'Steps', 'Transactional', 'Description'], ...recipes.map((recipe) => [recipe.name, recipe.steps.length, recipe.transactional ? 'yes' : 'no', recipe.description])]);
    return { ok: true, count: recipes.length, recipes };
  }
}
export default RecipeListCommand;
