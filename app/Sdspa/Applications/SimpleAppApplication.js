'use strict';

import { SdspaApplicationDefinition } from '#sdspa/studio/index.js';

export default class SimpleAppApplication extends SdspaApplicationDefinition {
  static id = 'simple-app';
  static version = '1.0.0';
  static basePath = '/simple-app';
  static preset = 'blank';
  static pages = ['simple-app.home'];
  static layouts = ['simple-app'];
  static regions = [];
  static modules = ['simple-app-home'];
  static integrations = [];
  static middleware = ['web'];
  static security = { sameOrigin: true };
}
