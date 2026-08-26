'use strict';
import { HttpRequestDefinition } from '#http/studio/index.js';
export default class StoreStudioUserRequest extends HttpRequestDefinition {
  static id = 'studio.users.store.request';
  static contentTypes = Object.freeze(['application/json']);
  static maxBytes = 64 * 1024;
  static schema = Object.freeze({
    type: 'object',
    required: Object.freeze(['name', 'email']),
    properties: Object.freeze({
      name: Object.freeze({ type: 'string', minLength: 1, maxLength: 120 }),
      email: Object.freeze({ type: 'string', format: 'email', maxLength: 320 }),
    }),
    additionalProperties: false,
  });
}
