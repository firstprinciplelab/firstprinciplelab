'use strict';
import { deepFreeze } from '../intelligence/support.js';
export class CssModuleContract {
  constructor(input = {}) { this.id = String(input.id || input.name || ''); if (!this.id) throw new TypeError('CSS module contract id is required.'); this.version = String(input.version || '1.0.0'); this.namespace = String(input.namespace || this.id); this.requiredTokens = Object.freeze({ ...(input.requiredTokens || {}) }); this.exportedTokens = Object.freeze({ ...(input.exportedTokens || {}) }); this.requiredRecipes = Object.freeze([...(input.requiredRecipes || [])].map(String)); this.exportedRecipes = Object.freeze([...(input.exportedRecipes || [])].map(String)); this.layers = Object.freeze([...(input.layers || [])].map(String)); this.capabilities = Object.freeze([...(input.capabilities || [])].map(String)); this.transitions = Object.freeze([...(input.transitions || [])].map(String)); this.metadata = deepFreeze({ ...(input.metadata || {}) }); deepFreeze(this); }
}
export default CssModuleContract;
