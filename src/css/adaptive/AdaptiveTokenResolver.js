'use strict';
export class AdaptiveTokenResolver { constructor(options = {}) { this.tokens = options.tokens || null; } resolve(name, context = {}, overrides = {}) { const key = String(name); const candidates = [`${key}.${context.mode}`, `${key}.${context.density}`, `${key}.${context.direction}`, key]; for (const candidate of candidates) { if (Object.prototype.hasOwnProperty.call(overrides, candidate)) return overrides[candidate]; const value = this.tokens?.get?.(candidate); if (value !== undefined && value !== null) return value; } return undefined; } }
export default AdaptiveTokenResolver;
