'use strict';

import { createDefaultEditorSchema } from '../core/Schema.js';
import { getEditorPlainText } from '../core/Document.js';

export class PlainTextRenderer {
  constructor(options = {}) {
    this.schema = options.schema || createDefaultEditorSchema();
  }

  render(document) {
    return getEditorPlainText(document, this.schema);
  }
}
