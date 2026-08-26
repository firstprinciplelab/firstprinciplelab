'use strict';

import { option, resolveService, write } from './support.js';

export class SdspaCompileCommand {
  constructor(app = null) { this.app = app; }
  static signature = 'sdspa:compile {--path= : Override manifest path} {--dry-run : Do not write} {--json : Emit JSON}';
  static command = 'sdspa:compile';
  static description = 'Compile application, shell, and page definitions into the bounded production SDSPA manifest.';
  signature = SdspaCompileCommand.signature;
  description = SdspaCompileCommand.description;

  async handle() {
    const experience = resolveService(this, 'sdspa.experience');
    if (!experience?.compileManifest) {
      write(this, { ok: false, code: 'SDSPA_EXPERIENCE_MISSING' });
      return 1;
    }
    const path = option(this, 'path', undefined);
    const dryRun = option(this, 'dry-run', false) === true;
    const result = await experience.compileManifest({ path, write: !dryRun });
    write(this, {
      ok: true,
      dryRun,
      file: result.file,
      counts: result.manifest.counts,
      generatedAt: result.manifest.generatedAt,
    });
    return 0;
  }
}

export default SdspaCompileCommand;
