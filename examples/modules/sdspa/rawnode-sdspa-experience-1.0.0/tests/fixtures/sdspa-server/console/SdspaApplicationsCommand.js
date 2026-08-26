'use strict';

import { resolveService, write } from './support.js';

export class SdspaApplicationsCommand {
  constructor(app = null) { this.app = app; }
  static signature = 'sdspa:applications {--json : Emit JSON}';
  static command = 'sdspa:applications';
  static description = 'List compiled SDSPA applications, shells, and page counts.';
  signature = SdspaApplicationsCommand.signature;
  description = SdspaApplicationsCommand.description;

  async handle() {
    const registry = resolveService(this, 'sdspa.applications');
    const snapshot = registry?.snapshot?.() || { applications: [], shells: [], pages: [] };
    write(this, {
      ok: !!registry,
      counts: snapshot.counts || {},
      applications: (snapshot.applications || []).map((application) => ({
        id: application.id,
        basePath: application.basePath,
        shell: application.shell,
        pages: (snapshot.pages || []).filter((page) => page.application === application.id).length,
      })),
      shells: (snapshot.shells || []).map((shell) => ({
        id: shell.id,
        view: shell.view,
        target: shell.target,
        pageTarget: shell.pageTarget,
        version: shell.version,
      })),
    });
    return registry ? 0 : 1;
  }
}

export default SdspaApplicationsCommand;
