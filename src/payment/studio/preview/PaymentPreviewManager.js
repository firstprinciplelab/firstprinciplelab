'use strict';

import path from 'node:path';
import { atomicWrite, ensureInside, redact, stableStringify } from '../support/index.js';

export class PaymentPreviewManager {
  constructor(options = {}) { this.root = path.resolve(options.root || process.cwd()); this.studio = options.studio || null; this.outputPath = ensureInside(this.root, path.resolve(this.root, options.outputPath || 'storage/framework/payment/previews'), 'payment previews path'); }
  async create(definition, options = {}) {
    const rendered = await this.studio.renderNamed(definition, options); const receipt = rendered.receipt?.toJSON?.() || rendered.receipt || null; const story = options.story || 'default'; const slug = String(definition).replace(/Payment$/,'').replace(/[^A-Za-z0-9]+/g,'-').toLowerCase(); const base = options.output ? ensureInside(this.root, path.resolve(this.root, options.output), 'payment preview output') : this.outputPath; const directory = ensureInside(base, path.join(base, slug, String(story).replace(/[^A-Za-z0-9._-]/g,'_')), 'payment preview directory');
    const lint = options.lint === false ? null : await this.studio.lintNamed(definition, options); const integrity = receipt ? await this.studio.verifyReceipt(receipt, { throw: false }) : null;
    const artifacts = { 'receipt.html': rendered.html, 'receipt.txt': rendered.text, 'receipt.md': rendered.markdown, 'receipt.json': `${JSON.stringify(receipt, null, 2)}
`, 'variables.json': `${JSON.stringify(rendered.redactedVariables || redact(rendered.variables), null, 2)}
`, 'integrity.json': `${JSON.stringify(integrity, null, 2)}
`, 'report.json': `${JSON.stringify({ render: rendered.toJSON(), lint }, null, 2)}
` };
    for (const [name, content] of Object.entries(artifacts)) await atomicWrite(path.join(directory, name), content, { mode: 0o600 });
    return { ok: lint?.ok !== false, definition, story, directory: path.relative(this.root, directory), files: Object.keys(artifacts), render: rendered.toJSON(), lint };
  }
}
export default PaymentPreviewManager;
