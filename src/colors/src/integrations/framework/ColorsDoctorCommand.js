'use strict';

import { DoctorCommand } from '../../console/commands/DoctorCommand.js';

function appBasePath(app) {
  try {
    if (typeof app?.basePath === 'function') return app.basePath();
    if (typeof app?.basePath === 'string') return app.basePath;
    if (typeof app?.path === 'function') return app.path();
  } catch {}
  return process.cwd();
}

export class ColorsDoctorCommand {
  constructor(app) {
    this.app = app;
    this.signature = 'colors:doctor {--imports} {--syntax} {--json}';
    this.description = 'Inspect RawNode Colors capabilities, health, compatibility, imports, and lifecycle risks.';
  }

  async handle(options = {}) {
    const colors = this.app?.resolve?.('colors') || this.app?.colors?.();
    if (!colors) throw new Error('[rawnode-colors] The colors service is not bound.');
    return new DoctorCommand(colors, { root: appBasePath(this.app) }).handle(options || {});
  }
}

export default ColorsDoctorCommand;
