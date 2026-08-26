'use strict';

export class CacheVariableValidator {
  validate(contract, value) {
    try {
      const compiled = typeof contract?.compile === 'function'
        ? contract.compile(value)
        : value;
      return Object.freeze({ ok: true, value: compiled, errors: [] });
    } catch (error) {
      return Object.freeze({
        ok: false,
        value: null,
        errors: Object.freeze([{
          code: error.code || 'CACHE_VARIABLE_INVALID',
          message: error.message,
        }]),
      });
    }
  }
}

export default CacheVariableValidator;
