'use strict';

import EditorLintReport from './EditorLintReport.js';

export class EditorDefinitionValidator {
  constructor(options = {}) { this.compiler = options.compiler; this.variables = options.variables; }
  validate(definition, options = {}) {
    const report = new EditorLintReport({ definition: definition?.id?.() || definition?.constructor?.name || null });
    let manifest = null;
    try { manifest = this.compiler.compile(definition, { throw: false, strictClient: options.strictClient === true }); }
    catch (error) { report.error(error.code || 'EDITOR_DEFINITION_COMPILE_FAILED', error.message, error.details || null); }
    if (manifest?.parity) report.merge(manifest.parity);
    if (manifest) {
      if (!manifest.blocks.length && !['plain-text', 'markdown'].includes(manifest.mode)) report.error('EDITOR_DEFINITION_BLOCKS_EMPTY', 'Block editor definitions must expose at least one block.');
      if (manifest.security.allowRawHtml === true) report.warning('EDITOR_DEFINITION_RAW_HTML', 'Raw HTML is enabled for this definition.');
      if (manifest.collaboration.enabled && !manifest.security.requireMembership) report.error('EDITOR_DEFINITION_COLLABORATION_MEMBERSHIP', 'Collaborative definitions must require membership.');
      if (manifest.publisher.requireWorkflow && !(manifest.workflow.states || []).length) report.error('EDITOR_DEFINITION_WORKFLOW_MISSING', 'Publisher requires a workflow, but the definition has none.');
      if (manifest.mode === 'markdown' && manifest.blocks.length) report.note('EDITOR_DEFINITION_MARKDOWN_BLOCKS_IGNORED', 'Markdown definitions use Markdown source as canonical data; block declarations are presentation hints only.');
    }
    const result = { ...report.toJSON(), manifest };
    if (!result.ok && options.throw !== false) { const error = new Error('Editor definition validation failed.'); error.code = 'EDITOR_DEFINITION_VALIDATION_FAILED'; error.details = result; throw error; }
    return Object.freeze(result);
  }
}
export default EditorDefinitionValidator;
