'use strict';

import { EnvironmentModuleDefinition } from '#dotenv/studio/index.js';

export default class ChatEnvironment extends EnvironmentModuleDefinition {
  static id = 'chat';
  static version = '1.0.0';
  static prefix = 'CHAT_';
  static fragment = '90-chat.env';
  static owner = 'rawnode-chat';

  static variables = Object.freeze({
    CHAT_ENABLED: Object.freeze({ type: 'boolean', default: true, lifecycle: 'restart', allowedSources: ['fragment', 'environment', 'local', 'environment-local', 'process'] }),
    CHAT_HTTP_PATH: Object.freeze({ type: 'string', default: '/chat', lifecycle: 'restart', maxBytes: 256, allowedSources: ['fragment', 'environment', 'local', 'environment-local', 'process'] }),
    CHAT_WS_NAMESPACE: Object.freeze({ type: 'string', default: '/chat', lifecycle: 'restart', maxBytes: 256, allowedSources: ['fragment', 'environment', 'local', 'environment-local', 'process'] }),
    CHAT_DEFAULT_ROOM: Object.freeze({ type: 'string', default: 'general', lifecycle: 'reloadable', maxBytes: 128, allowedSources: ['fragment', 'environment', 'local', 'environment-local', 'process'] }),
    CHAT_MESSAGE_MAX_BYTES: Object.freeze({ type: 'integer', default: 5000, lifecycle: 'reloadable', allowedSources: ['fragment', 'environment', 'local', 'environment-local', 'process'] }),
    CHAT_DIAGNOSTICS: Object.freeze({ type: 'boolean', default: false, lifecycle: 'diagnostic', allowedSources: ['fragment', 'environment', 'local', 'environment-local', 'process'] }),
  });
}
