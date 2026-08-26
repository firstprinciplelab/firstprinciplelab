'use strict';

import { SdspaLayoutDefinition } from '#sdspa/studio/index.js';

export default class SimpleLayout extends SdspaLayoutDefinition {
  static id = 'simple';
  static version = '1.0.0';
  static view = 'layouts.sdspa.simple';
  static target = '#rn-layout';
  static pageTarget = '#app';
  static compatibilityKey = 'simple:v1';
  static assets = [];
  static modules = [];
  static regions = [];
  static security = { sameOrigin: true, allowInlineScripts: false };
}
