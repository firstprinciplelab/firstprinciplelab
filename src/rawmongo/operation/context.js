'use strict';

import { createOperationContext } from '../core/operation-context.js';

/**
 * Compatibility wrapper around the canonical operation-context factory.
 */
export class OperationContext {
  constructor(input = {}, defaults = {}) {
    const command = input.command || defaults.command || {};
    const dbName = input.dbName || defaults.dbName || 'admin';
    return createOperationContext(dbName, command, input, defaults);
  }

  static create(input = {}, defaults = {}) {
    if (input && input.__rawMongoOperationContext === true) return input;
    return new OperationContext(input, defaults);
  }
}
