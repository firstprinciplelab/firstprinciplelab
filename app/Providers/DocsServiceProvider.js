'use strict';
// app/Providers/DocsServiceProvider.js

import { getDocsRuntime } from '#services/Docs/DocsRuntime.js';

export default class DocsServiceProvider {
  static priority = 18;
  static dependencies = ['app'];

  constructor(app) {
    this.app = app;
  }

  register() {
    const app = this.app;
    app.singleton('docs', () => getDocsRuntime({ root: app.rootPath || process.cwd() }));
    app.alias?.('docs.runtime', 'docs');
    app.singleton('docs.catalog', () => app.resolve('docs').catalog);
    app.singleton('docs.manifest', () => app.resolve('docs').manifest);
    app.singleton('docs.search', () => app.resolve('docs').search);
    app.singleton('docs.navigation', () => app.resolve('docs').navigation);
    app.singleton('docs.metrics', () => app.resolve('docs').metrics);
    if (typeof app.docs !== 'function') app.docs = () => app.resolve('docs');
  }

  async boot() {
    const runtime = this.app.resolve('docs');
    await runtime.ready();
  }

  async teardown() {}
}
