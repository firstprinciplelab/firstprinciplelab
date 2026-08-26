'use strict';

import { createDefaultEditorSchema } from '../core/Schema.js';
import { normalizeEditorDocument } from '../core/Document.js';

export class JsonRenderer {
  constructor(options = {}) {
    this.schema = options.schema || createDefaultEditorSchema();
  }

  render(document, options = {}) {
    const normalized = normalizeEditorDocument(document, this.schema);
    return options.stringify === false ? normalized : JSON.stringify(normalized, null, options.pretty ? 2 : 0);
  }
}
