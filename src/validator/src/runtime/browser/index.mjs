'use strict';
export * from './NativeConstraintBridge.mjs';
export * from './CrossTabValidationCoordinator.mjs';
export * from './RemoteValidationClient.mjs';
export * from './BrowserFormController.mjs';
export * from './BrowserValidationRuntime.mjs';
export * from '../../universal/index.mjs';

import { BrowserValidationRuntime } from './BrowserValidationRuntime.mjs';
export function installBrowserValidator(options = {}) {
  const existing = globalThis.RawNode?.validator || globalThis.rawnode?.validator;
  if (existing instanceof BrowserValidationRuntime && !existing.closed) return existing;
  const runtime = new BrowserValidationRuntime(options);
  globalThis.RawNode = globalThis.RawNode && typeof globalThis.RawNode === 'object' ? globalThis.RawNode : {};
  globalThis.rawnode = globalThis.rawnode && typeof globalThis.rawnode === 'object' ? globalThis.rawnode : {};
  globalThis.RawNode.validator = runtime; globalThis.rawnode.validator = runtime;
  return runtime;
}
export default BrowserValidationRuntime;
