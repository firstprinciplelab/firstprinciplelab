'use strict';

import { SdspaLayoutDefinition } from '#sdspa/studio/index.js';

export default class SimpleAppLayout extends SdspaLayoutDefinition {
  static id = 'simple-app';
  static version = '1.0.0';
  static view = 'layouts.sdspa.simple-app';
  static target = '#rn-layout';
  static pageTarget = '#app';
  static compatibilityKey = 'simple-app:v1';
  static assets = [];
  static modules = [];
  static regions = [];
  static security = { sameOrigin: true, allowInlineScripts: false };
}
