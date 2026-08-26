'use strict';

import { kebab } from '../support/index.js';

export class ReceiptDefinition {
  constructor(snapshot = null, context = {}) { this.snapshot = snapshot; this.context = context; this.__rawnodeReceiptDefinition = true; }
  name() { return this.constructor.receiptName || this.constructor.name; }
  slug() { return kebab(this.name().replace(/Receipt$/, '')); }
  views() { return { html: `payment::receipts.${this.slug()}.html`, markdown: `payment::receipts.${this.slug()}.markdown`, text: `payment::receipts.${this.slug()}.text`, title: `payment::receipts.${this.slug()}.title`, layout: 'payment::layouts.receipt' }; }
  variables() { return {}; }
  locale() { return this.context.locale || 'en'; }
  theme() { return this.context.theme || null; }
  tenant() { return this.context.tenant || this.context.tenantId || null; }
}
export default ReceiptDefinition;
