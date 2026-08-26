'use strict';

import { deepFreeze, estimateBytes, redact } from '../support/index.js';

export class EditorRenderResult {
  constructor(input = {}) {
    this.ok = input.ok !== false;
    this.definition = input.definition || null;
    this.story = input.story || null;
    this.document = deepFreeze({ ...(input.document || {}) });
    this.formats = deepFreeze({ ...(input.formats || {}) });
    this.variables = deepFreeze({ ...(input.variables || {}) });
    this.manifest = deepFreeze({ ...(input.manifest || {}) });
    this.report = deepFreeze({ ...(input.report || {}) });
    this.metadata = deepFreeze({ ...(input.metadata || {}) });
    this.bytes = deepFreeze(Object.fromEntries(Object.entries(this.formats).map(([key, value]) => [key, estimateBytes(value)])));
    Object.freeze(this);
  }
  format(name) { return this.formats[String(name)] ?? null; }
  toJSON() { return { ok: this.ok, definition: this.definition, story: this.story, document: this.document, formats: this.formats, variables: redact(this.variables), manifest: this.manifest, report: this.report, metadata: this.metadata, bytes: this.bytes }; }
}
export default EditorRenderResult;
