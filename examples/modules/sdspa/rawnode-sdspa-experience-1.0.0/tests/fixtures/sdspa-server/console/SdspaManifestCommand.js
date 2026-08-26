'use strict';
import { resolveService, write } from './support.js';

export class SdspaManifestCommand {
  constructor(app = null) { this.app = app; }
  static signature = 'sdspa:manifest {--json : Emit JSON}';
  static command = 'sdspa:manifest';
  static description = 'Inspect the resolved SDSPA asset, module, layout, and page manifest.';
  signature = SdspaManifestCommand.signature;
  description = SdspaManifestCommand.description;

  async handle() {
    const manifest = resolveService(this, 'sdspa.manifest')?.snapshot?.() || {};
    write(this, manifest);
    return 0;
  }
}
export default SdspaManifestCommand;
