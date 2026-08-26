'use strict';

import { clone, deepFreeze } from '../support/index.js';

export class StorageRenderResult {
  constructor(input = {}) {
    this.ok = input.ok !== false;
    this.view = input.view || null;
    this.markdown = input.markdown || null;
    this.html = input.html || null;
    this.text = input.text || null;
    this.data = deepFreeze(clone(input.data || {}, { circular: 'throw' }));
    this.meta = deepFreeze(clone(input.meta || {}, { circular: 'throw' }));
    this.report = input.report?.toJSON?.() || input.report || null;
    Object.freeze(this);
  }
  toJSON() { return { ok: this.ok, view: this.view, markdown: this.markdown, html: this.html, text: this.text, data: this.data, meta: this.meta, report: this.report }; }
}

export default StorageRenderResult;
