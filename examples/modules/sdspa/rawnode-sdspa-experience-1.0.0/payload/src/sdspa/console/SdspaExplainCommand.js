'use strict';

import { option, resolveService, write } from './support.js';

export class SdspaExplainCommand {
  constructor(app = null) { this.app = app; }
  static signature = 'sdspa:explain {page} {--field= : Explain one effective field} {--json : Emit JSON}';
  static command = 'sdspa:explain';
  static description = 'Explain a page effective descriptor and the origin of every inherited SDSPA field.';
  signature = SdspaExplainCommand.signature;
  description = SdspaExplainCommand.description;

  async handle() {
    const experience = resolveService(this, 'sdspa.experience');
    if (!experience?.explain) {
      write(this, { ok: false, code: 'SDSPA_EXPERIENCE_MISSING', message: 'sdspa.experience is not registered.' });
      return 1;
    }
    const page = this.argument?.('page') || this.args?.page || '/';
    const field = option(this, 'field', null);
    const result = await experience.explain(String(page));
    write(this, field ? {
      page,
      field,
      value: getPath(result.options, field),
      origin: result.origins?.[field] || null,
      layers: result.layers,
      fingerprint: result.fingerprint,
    } : result);
    return 0;
  }
}

function getPath(value, path) {
  let cursor = value;
  for (const segment of String(path || '').split('.').filter(Boolean)) {
    if (cursor == null) return undefined;
    cursor = cursor[segment];
  }
  return cursor;
}

export default SdspaExplainCommand;
