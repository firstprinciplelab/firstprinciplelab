'use strict';
export class ResourceBudgetResolver { resolve(input = {}) { const constrained = input.dataSaver === true || ['slow-2g','2g'].includes(input.network) || input.memoryClass === 'low'; return Object.freeze({ profile: constrained ? 'constrained' : 'full', capabilities: constrained ? ['css-core','motion-reduced'] : ['css-core','motion-full','effects-rich'], tokens: constrained ? { 'effects.blur': '0px', 'motion.duration-scale': 0.5 } : {} }); } }
export default ResourceBudgetResolver;
