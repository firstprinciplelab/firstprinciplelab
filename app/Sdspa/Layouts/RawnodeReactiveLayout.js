'use strict';

import { SdspaLayoutDefinition } from '#sdspa/studio/index.js';

export default class RawnodeReactiveLayout extends SdspaLayoutDefinition {
  static id = 'rawnode-reactive';
  static version = '1.0.0';
  static view = 'layouts.sdspa.rawnode-reactive';
  static target = '#rn-layout';
  static pageTarget = '#app';
  static compatibilityKey = 'rawnode-reactive:v1';
  static assets = [];
  static modules = [];
  static regions = [];
  static security = { sameOrigin: true, allowInlineScripts: false };
}
