'use strict';

import { WebSocketApplicationDefinition } from '#ws/studio/index.js';

export default class ForumApplication extends WebSocketApplicationDefinition {
  static id = 'forum';
  static version = '1.0.0';
  static namespace = '/forum';
  static definitions = Object.freeze([]);
  static middleware = Object.freeze([]);
  static clientApplication = 'forum.client';
  static autoRegister = false;
}
