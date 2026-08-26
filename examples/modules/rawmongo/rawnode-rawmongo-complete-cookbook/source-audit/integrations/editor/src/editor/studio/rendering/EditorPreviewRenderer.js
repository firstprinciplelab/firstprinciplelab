'use strict';

import EditorRenderResult from './EditorRenderResult.js';
import EditorLintReport from '../validation/EditorLintReport.js';
import { deepMerge, safeError } from '../support/index.js';

export class EditorPreviewRenderer {
  constructor(options = {}) {
    this.engineResolver = options.engineResolver || (() => null);
    this.viewResolver = options.viewResolver || (() => null);
    this.variablesValidator = options.variablesValidator || null;
    this.documentValidator = options.documentValidator || null;
    this.logger = options.logger || console;
    this.namespace = options.namespace || 'editor';
    this.viewsPath = options.viewsPath || 'resources/views/editor';
  }

  registerNamespace(view = this.viewResolver?.()) {
    try { view?.namespace?.(this.namespace, this.viewsPath); } catch {}
    return view;
  }

  async render(definition, options = {}) {
    const described = definition.describe?.() || definition;
    const report = new EditorLintReport({ definition: described.id });
    const variableResult = this.variablesValidator?.validate?.(described.variables, options.variables || {}, { definition: described.id, throw: false, unknown: options.unknownVariables });
    if (variableResult?.report) report.merge(variableResult.report);
    const variables = variableResult?.data || options.variables || {};
    const document = deepMerge({}, described.initialDocument || {}, options.document || {});
    if (!document.meta) document.meta = {};
    document.meta.definition = described.id;
    document.meta.definitionVersion = described.version;
    const documentResult = this.documentValidator?.validate?.(document, { definition: described.id, mode: described.mode, throw: false, maxBytes: described.limits?.maxDocumentBytes, maxBlocks: described.limits?.maxBlocks });
    if (documentResult) report.merge(documentResult);
    const engine = options.engine || this.engineResolver?.();
    const formats = Object.create(null);
    const requested = options.formats || described.preview?.formats || ['html', 'markdown', 'text', 'json'];
    for (const format of requested) {
      try { formats[format] = await renderFormat(engine, document, format, { ...options.context, variables, definition: described }); }
      catch (error) { report.error(error.code || 'EDITOR_RENDER_FORMAT_FAILED', `Failed to render [${format}]: ${error.message}`, safeError(error)); }
    }
    const view = this.registerNamespace(options.view || this.viewResolver?.());
    const wrapper = options.wrapperView ?? described.preview?.view;
    if (wrapper && view?.render && formats.html) {
      try {
        formats.page = await view.render(wrapper, { definition: described, document, content: formats.html, formats, variables, report: report.toJSON() }, { hydrate: false, target: 'ssr' });
      } catch (error) {
        if (options.requireWrapper) report.error(error.code || 'EDITOR_PREVIEW_VIEW_FAILED', error.message, safeError(error));
        else report.warning(error.code || 'EDITOR_PREVIEW_VIEW_FAILED', `Preview wrapper [${wrapper}] could not be rendered; raw editor HTML remains available.`, safeError(error));
      }
    }
    return new EditorRenderResult({ ok: report.ok, definition: described.id, story: options.story || null, document, formats, variables, manifest: options.manifest || {}, report: report.toJSON(), metadata: { mode: described.mode, schemaVersion: described.schemaVersion } });
  }
}

async function renderFormat(engine, document, format, context) {
  if (!engine) return fallback(document, format);
  if (format === 'html') {
    if (typeof engine.renderHtml === 'function') return engine.renderHtml(document, context);
    if (typeof engine.render === 'function') return engine.render(document, 'html', context);
  }
  if (format === 'text') {
    if (typeof engine.plainText === 'function') return engine.plainText(document, context);
    if (typeof engine.render === 'function') return engine.render(document, 'text', context);
  }
  if (format === 'markdown' && typeof engine.render === 'function') return engine.render(document, 'markdown', context);
  if (format === 'json' && typeof engine.render === 'function') return engine.render(document, 'json', context);
  return fallback(document, format);
}
function fallback(document, format) {
  if (format === 'json') return JSON.stringify(document, null, 2);
  const text = (document.blocks || []).map((block) => (block.children || []).map((leaf) => leaf?.text || '').join('') || block.code || '').join('\n\n');
  if (format === 'text' || format === 'markdown') return text;
  return `<article data-editor-document="${escapeHtml(document.id || '')}">${text.split('\n').map((line) => `<p>${escapeHtml(line)}</p>`).join('')}</article>`;
}
function escapeHtml(value) { return String(value).replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[character])); }
export default EditorPreviewRenderer;
