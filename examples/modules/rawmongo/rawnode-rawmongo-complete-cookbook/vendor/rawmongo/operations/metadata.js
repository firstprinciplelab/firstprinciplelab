'use strict';
export const kOperationMetadata = Symbol.for('rawnode.rawmongo.operationMetadata');
export function attachOperationMetadata(result, metadata) {
  if (result && (typeof result === 'object' || typeof result === 'function')) Object.defineProperty(result, kOperationMetadata, { value: Object.freeze({ ...metadata }), enumerable: false, configurable: true });
  return result;
}
export function getOperationMetadata(result) { return result?.[kOperationMetadata] || null; }
