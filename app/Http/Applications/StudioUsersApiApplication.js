'use strict';
import { HttpApplicationDefinition } from '#http/studio/index.js';
import StoreStudioUserEndpoint from '../Endpoints/Studio/StoreStudioUserEndpoint.js';
export default class StudioUsersApiApplication extends HttpApplicationDefinition {
  static id = 'studio.users.api';
  static version = '1.0.0';
  static prefix = '/api/studio';
  static middleware = Object.freeze(['api']);
  static endpoints = Object.freeze([StoreStudioUserEndpoint]);
}
