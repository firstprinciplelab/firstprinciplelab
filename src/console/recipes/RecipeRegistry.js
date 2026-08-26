'use strict';

export class RecipeRegistry {
  constructor() { this.recipes = new Map(); this.frozen = false; }
  define(name, definition) {
    if (this.frozen) throw new Error('Recipe registry is frozen.');
    const key = String(name || '').trim().toLowerCase();
    if (!key) throw new TypeError('Recipe name is required.');
    const recipe = typeof definition === 'function' ? buildRecipe(key, definition) : normalizeRecipe(key, definition);
    if (this.recipes.has(key)) throw new Error(`Recipe [${key}] is already defined.`);
    this.recipes.set(key, recipe);
    return recipe;
  }
  get(name) { return this.recipes.get(String(name || '').trim().toLowerCase()) || null; }
  has(name) { return !!this.get(name); }
  list() { return [...this.recipes.values()].map((recipe) => ({ ...recipe, steps: recipe.steps.map((step) => ({ ...step })) })); }
  freeze() { this.frozen = true; return this; }
}

function buildRecipe(name, callback) {
  const steps = [];
  const builder = {
    command(command, args = [], options = {}) {
      const step = { type: 'command', command: String(command), args, options: { ...(options.options || {}) }, continueOnError: options.continueOnError === true, rollback: options.rollback || null, label: options.label || null };
      steps.push(step); return builder;
    },
    step(callback, options = {}) { steps.push({ type: 'callback', callback, continueOnError: options.continueOnError === true, rollback: options.rollback || null, label: options.label || callback?.name || null }); return builder; },
  };
  callback(builder);
  return normalizeRecipe(name, { steps });
}
function normalizeRecipe(name, definition = {}) {
  const steps = Array.isArray(definition.steps) ? definition.steps.map((step) => ({ ...step })) : [];
  return Object.freeze({ name, description: String(definition.description || ''), transactional: definition.transactional !== false, steps: Object.freeze(steps) });
}

export default RecipeRegistry;
