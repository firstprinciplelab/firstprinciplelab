'use strict';

import { clone } from '../support/index.js';

export class EditorRepairPlanner {
  constructor(options = {}) { this.schemaResolver = options.schemaResolver || (() => null); this.documentValidator = options.documentValidator || null; }
  plan(document, options = {}) {
    const schema = options.schema || this.schemaResolver?.();
    const next = clone(document || {});
    const changes = [];
    const known = new Set((schema?.snapshot?.().blocks || []).map((entry) => entry.type));
    if (!Array.isArray(next.blocks)) { next.blocks = []; changes.push(change('blocks', 'replace-invalid-blocks-array', true)); }
    const seen = new Set();
    next.blocks = next.blocks.flatMap((block, index) => {
      if (!block || typeof block !== 'object') { changes.push(change(`blocks[${index}]`, 'remove-invalid-block', false)); return []; }
      const output = { ...block };
      if (!output.id || seen.has(output.id)) { output.id = `${output.type || 'block'}-${index + 1}`; changes.push(change(`blocks[${index}].id`, 'assign-unique-block-id', true)); }
      seen.add(output.id);
      if (!known.has(output.type)) {
        if (options.unknown === 'remove') { changes.push(change(`blocks[${index}]`, `remove-unknown-block:${output.type}`, false)); return []; }
        if (options.unknown === 'paragraph') { output.type = 'paragraph'; output.children ||= [{ text: output.text || '' }]; changes.push(change(`blocks[${index}].type`, 'replace-unknown-with-paragraph', false)); }
        else output.__unknown = true;
      }
      return [output];
    });
    const validation = this.documentValidator?.validate?.(next, { throw: false, schema }) || { ok: true };
    return Object.freeze({ ok: validation.ok, documentId: next.id || null, currentVersion: next.version || 0, changes: Object.freeze(changes), destructive: changes.filter((item) => !item.safe), safe: changes.every((item) => item.safe), document: next, validation });
  }
}
function change(path, action, safe) { return Object.freeze({ path, action, safe }); }
export default EditorRepairPlanner;
