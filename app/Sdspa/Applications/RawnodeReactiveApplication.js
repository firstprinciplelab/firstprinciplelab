'use strict';

import { SdspaApplicationDefinition } from '#sdspa/studio/index.js';

export default class RawnodeReactiveApplication extends SdspaApplicationDefinition {
  static id = 'rawnode-reactive';
  static version = '1.0.0';
  static basePath = '/rawnode-reactive';
  static preset = 'blank';
  static pages = ['rawnode-reactive.home'];
  static layouts = ['rawnode-reactive'];
  static regions = [];
  static modules = ['rawnode-reactive-home'];
  static integrations = [];
  static middleware = ['web'];
  static security = { sameOrigin: true };
}
