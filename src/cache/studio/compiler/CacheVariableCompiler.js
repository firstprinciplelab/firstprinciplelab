'use strict';

export class CacheVariableCompiler {
  compile(contract) {
    return Object.freeze(
      contract?.toJSON?.()
      || {
        schema: contract?.schema || contract || {},
        unknown: 'error',
      },
    );
  }
}

export default CacheVariableCompiler;
