'use strict';

import { option, resolveService, write } from './support.js';

export class SdspaPagesCommand {
  constructor(app = null) { this.app = app; }
  static signature = 'sdspa:pages {--application= : Filter by application} {--json : Emit JSON}';
  static command = 'sdspa:pages';
  static description = 'List convention, manifest, and explicit SDSPA pages.';
  signature = SdspaPagesCommand.signature;
  description = SdspaPagesCommand.description;

  async handle() {
    const registry = resolveService(this, 'sdspa.applications');
    const application = option(this, 'application', null);
    const pages = registry?.snapshot?.().pages || [];
    const filtered = application
      ? pages.filter((page) => page.application === application)
      : pages;
    write(this, {
      ok: !!registry,
      count: filtered.length,
      pages: filtered.map((page) => ({
        id: page.id,
        application: page.application,
        path: page.path,
        routeName: page.routeName,
        view: page.view,
        autoRoute: page.autoRoute,
      })),
    });
    return registry ? 0 : 1;
  }
}

export default SdspaPagesCommand;
