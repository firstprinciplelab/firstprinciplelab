'use strict';

import { EnvironmentStoryDefinition } from '#dotenv/studio/index.js';

export default class ChatDefaultEnvironmentStory extends EnvironmentStoryDefinition {
  static id = 'chat.default';
  static module = 'chat';
  static environment = 'development';
  static sources = Object.freeze({
    fragment: Object.freeze({ CHAT_ENABLED: 'true', CHAT_HTTP_PATH: '/chat' }),
  });
  static expected = Object.freeze({ ok: true, restartRequired: ['CHAT_ENABLED', 'CHAT_HTTP_PATH'] });
}
