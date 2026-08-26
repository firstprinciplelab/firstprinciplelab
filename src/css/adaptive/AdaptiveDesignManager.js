'use strict';
import { AdaptiveContext } from './AdaptiveContext.js';
import { AdaptiveStateChannel } from './AdaptiveStateChannel.js';
import { AdaptiveRecipe } from './AdaptiveRecipe.js';
import { AdaptiveTokenResolver } from './AdaptiveTokenResolver.js';
import { ContentDensityPlanner } from './ContentDensityPlanner.js';
import { LocaleLayoutPlanner } from './LocaleLayoutPlanner.js';
import { AccessibilityPreferenceResolver } from './AccessibilityPreferenceResolver.js';
import { ResourceBudgetResolver } from './ResourceBudgetResolver.js';
import { AdaptiveStylePlanner } from '../intelligence/AdaptiveStylePlanner.js';
import { deepFreeze } from '../intelligence/support.js';
export class AdaptiveDesignManager { constructor(options = {}) { this.channel = options.channel || new AdaptiveStateChannel(options.initial); this.planner = options.planner || new AdaptiveStylePlanner(options); this.tokens = options.tokenResolver || new AdaptiveTokenResolver({ tokens: options.tokens }); this.density = options.density || new ContentDensityPlanner(); this.locale = options.locale || new LocaleLayoutPlanner(); this.accessibility = options.accessibility || new AccessibilityPreferenceResolver(); this.resource = options.resource || new ResourceBudgetResolver(); this.recipes = new Map(); this.maxRecipes = Math.max(1, Number(options.maxRecipes || 10_000)); }
  define(input) { const recipe = input instanceof AdaptiveRecipe ? input : new AdaptiveRecipe(input); if (!this.recipes.has(recipe.id) && this.recipes.size >= this.maxRecipes) throw Object.assign(new RangeError('Adaptive recipe limit exceeded.'), { code: 'CSS_ADAPTIVE_RECIPE_LIMIT' }); this.recipes.set(recipe.id, recipe); return recipe; }
  resolve(id, input = {}) { const recipe = this.recipes.get(String(id)); if (!recipe) throw Object.assign(new Error(`Adaptive recipe '${id}' not found.`), { code: 'CSS_ADAPTIVE_RECIPE_MISSING' }); const context = input instanceof AdaptiveContext ? input : new AdaptiveContext({ ...this.channel.get(), ...input }); const density = this.density.plan({ ...input, preferred: input.preferredDensity || input.density || context.density, container: context.container }); const locale = this.locale.plan(context); const accessibility = this.accessibility.resolve(context.accessibility); const resource = this.resource.resolve(context.resource); const result = recipe.resolve({ ...context.toJSON(), density: density.density, resourceProfile: resource.profile }, this.planner); return deepFreeze({ context, recipe: result, environment: { density, locale, accessibility, resource }, tokens: { ...density.tokens, ...locale.tokens, ...accessibility.tokens, ...resource.tokens, ...(result.output.tokens || {}) }, attributes: { ...density.attributes, ...locale.attributes, ...accessibility.attributes, ...(result.output.attributes || {}) } }); }
  snapshot() { return deepFreeze({ channel: this.channel.snapshot(), recipes: [...this.recipes.keys()] }); }
}
export default AdaptiveDesignManager;
