'use strict';

import { currentExecutionContext } from '../runtime/ExecutionContext.mjs';

export function createMockFacade(fileSandbox) {
  const sandbox = () => currentExecutionContext()?.mock || fileSandbox;
  const methods = [
    'fn', 'spyOn', 'stub', 'module', 'unmock', 'requireActual', 'importActual', 'import',
    'useFakeTimers', 'useRealTimers', 'setSystemTime', 'guardNetwork',
    'clearAllMocks', 'resetAllMocks', 'restoreAllMocks',
  ];
  const facade = {};
  for (const method of methods) facade[method] = (...args) => sandbox()[method](...args);
  Object.defineProperties(facade, {
    clock: { enumerable: true, get: () => sandbox().clock },
    env: { enumerable: true, get: () => sandbox().environment },
  });
  return Object.freeze(facade);
}
