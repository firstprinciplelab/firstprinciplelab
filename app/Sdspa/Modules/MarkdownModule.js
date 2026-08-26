'use strict';

import { SdspaModuleDefinition } from '#sdspa/studio/index.js';

export default class MarkdownModule extends SdspaModuleDefinition {
  static id = "markdown";
  static specifier = "/assets/js/sdspa/app/modules/markdown.js";
  static mount = 'mount';
  static unmount = 'unmount';
  static dependencies = [];
  static required = true;
  static timeoutMs = 15_000;
  static owner = 'sdspa:page';
}
