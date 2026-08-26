'use strict';

import { SdspaModuleDefinition } from '#sdspa/studio/index.js';

export default class ChatForumModule extends SdspaModuleDefinition {
  static id = "chat-forum";
  static specifier = "/assets/js/sdspa/app/modules/chat-forum.js";
  static mount = 'mount';
  static unmount = 'unmount';
  static dependencies = [];
  static required = true;
  static timeoutMs = 15_000;
  static owner = 'sdspa:page';
}
