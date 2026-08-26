'use strict';

import { clone, redact } from '../support/index.js';

export class PaymentRenderResult {
  constructor(input = {}) { this.definition = input.definition || null; this.receipt = input.receipt || null; this.story = input.story || null; this.title = String(input.title || ''); this.html = String(input.html || ''); this.text = String(input.text || ''); this.markdown = String(input.markdown || ''); this.variables = Object.freeze(clone(input.variables || {}, { circular: 'throw' })); this.redactedVariables = Object.freeze(clone(input.redactedVariables || redact(input.variables || {}), { circular: 'throw' })); this.meta = Object.freeze(clone(input.meta || {})); this.views = Object.freeze(clone(input.views || {})); this.durationMs = Number(input.durationMs || 0); this.bytes = Object.freeze({ html: Buffer.byteLength(this.html), text: Buffer.byteLength(this.text), markdown: Buffer.byteLength(this.markdown) }); Object.freeze(this); }
  toJSON(options = {}) { return { definition: this.definition, receipt: this.receipt?.id || this.receipt || null, story: this.story, title: this.title, variables: options.includeVariables ? clone(this.redactedVariables) : undefined, meta: clone(this.meta), views: clone(this.views), durationMs: this.durationMs, bytes: { ...this.bytes }, html: options.includeContent ? this.html : undefined, text: options.includeContent ? this.text : undefined, markdown: options.includeContent ? this.markdown : undefined }; }
}
export default PaymentRenderResult;
