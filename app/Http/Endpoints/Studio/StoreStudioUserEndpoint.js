'use strict';
import { HttpEndpointDefinition } from '#http/studio/index.js';
import StoreStudioUserRequest from '../../Requests/StoreStudioUserRequest.js';
export default class StoreStudioUserEndpoint extends HttpEndpointDefinition {
  static id = 'studio.users.store';
  static name = 'api.studio.users.store';
  static version = '1.0.0';
  static endpointKind = 'resource';
  static method = 'POST';
  static path = '/api/studio/users';
  static middleware = Object.freeze(['api', 'auth:api', 'throttle:api', 'http.idempotency']);
  static tags = Object.freeze(['studio', 'users', 'write']);
  static session = false;
  static csrf = false;
  static timeoutMs = 5_000;
  static request = Object.freeze({
    contentTypes: StoreStudioUserRequest.contentTypes,
    maxBytes: StoreStudioUserRequest.maxBytes,
    schema: StoreStudioUserRequest.schema,
  });
  static response = Object.freeze({
    status: 201,
    mode: 'json',
    contentTypes: Object.freeze(['application/json']),
    maxBytes: 64 * 1024,
    schema: Object.freeze({ type: 'object', required: Object.freeze(['data']) }),
  });
  static auth = Object.freeze({ required: true, guard: 'api', ability: 'users.create', resource: 'user' });
  static rateLimit = Object.freeze({ preset: 'api', limit: 120, windowMs: 60_000 });
  static idempotency = Object.freeze({ required: true, header: 'idempotency-key', ttlMs: 86_400_000 });
  static security = Object.freeze({ sameOrigin: false, cors: 'api', expose: false });
}
