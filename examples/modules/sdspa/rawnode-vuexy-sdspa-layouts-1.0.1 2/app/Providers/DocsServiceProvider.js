'use strict';

import { DocsNavigation } from '../Services/Docs/DocsNavigation.js';
import defaultNavigation from '../../config/docs-navigation.js';

export class DocsServiceProvider {
  static dependencies = ['app'];
  static provides = ['docs.navigation'];

  constructor(app) {
    this.app = app;
  }

  register() {
    this.app.singleton('docs.navigation', () => {
      let configured = defaultNavigation;
      try { configured = this.app.resolve('config')?.get?.('docsNavigation') || defaultNavigation; }
      catch {}
      return new DocsNavigation(configured);
    });
  }
}

export default DocsServiceProvider;
