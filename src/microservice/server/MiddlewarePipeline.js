'use strict';

import { ContractViolationError } from '../errors/MicroserviceError.js';

export class MiddlewarePipeline {
  constructor(options = {}) { this.container = options.container || null; this.aliases = new Map(Object.entries(options.aliases || {})); this.maxDepth = Math.max(1, Number(options.maxDepth) || 64); }
  resolve(entry) {
    if (typeof entry === 'string') { const target = this.aliases.get(entry) || entry; try { return this.container?.tryResolve?.(target) ?? this.container?.resolve?.(target) ?? target; } catch { return target; } }
    if (typeof entry === 'function' && /^class\s/u.test(Function.prototype.toString.call(entry))) { try { return this.container?.make?.(entry) ?? new entry(); } catch { return new entry(); } }
    return entry;
  }
  compile(entries = [], destination) {
    const stack = entries.flat().filter(Boolean); if (stack.length > this.maxDepth) throw new ContractViolationError(`Microservice middleware exceeds ${this.maxDepth} entries.`, { code: 'MICROSERVICE_MIDDLEWARE_DEPTH' });
    return async (context) => {
      let cursor = -1;
      const dispatch = async (index) => {
        if (index <= cursor) throw new ContractViolationError('Microservice middleware called next() more than once.', { code: 'MICROSERVICE_MIDDLEWARE_NEXT_REUSED' });
        cursor = index; if (index >= stack.length) return await destination(context);
        const resolved = this.resolve(stack[index]); const handler = typeof resolved === 'function' ? resolved : resolved?.handle;
        if (typeof handler !== 'function') throw new ContractViolationError('Microservice middleware is not callable.', { code: 'MICROSERVICE_MIDDLEWARE_INVALID' });
        return await handler.call(resolved, context, () => dispatch(index + 1));
      };
      return await dispatch(0);
    };
  }
}
export default MiddlewarePipeline;
