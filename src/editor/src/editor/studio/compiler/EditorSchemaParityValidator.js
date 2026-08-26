'use strict';

function names(values, key = 'type') {
  return new Map((values || []).map((value) => [String(value?.[key] || value?.name || value), value]));
}

export class EditorSchemaParityValidator {
  validate(input = {}) {
    const errors = [];
    const warnings = [];
    const serverBlocks = names(input.server?.blocks || []);
    const serverMarks = names(input.server?.marks || []);
    const clientBlocks = names(input.client?.blocks || input.definition?.blocks || []);
    const clientMarks = names(input.client?.marks || input.definition?.marks || []);
    const publisherBlocks = new Set((input.publisher?.blocks || input.definition?.publisher?.metadata?.blocks || []).map(String));
    const requiredFormats = new Set(input.definition?.publisher?.formats || ['html', 'markdown', 'text', 'json']);
    const mode = String(input.definition?.mode || input.definition?.canonicalMode || 'block').toLowerCase();
    const schemaDrivenClient = !['plain-text', 'text', 'markdown'].includes(mode);

    for (const [name] of clientBlocks) if (!serverBlocks.has(name)) errors.push(issue('EDITOR_SCHEMA_CLIENT_BLOCK_UNSUPPORTED', `Client block [${name}] is not registered by the server schema.`, { block: name }));
    for (const [name] of serverBlocks) if (!clientBlocks.has(name) && input.strictClient === true && schemaDrivenClient) errors.push(issue('EDITOR_SCHEMA_SERVER_BLOCK_UNRENDERABLE', `Server block [${name}] is not declared in the client schema.`, { block: name }));
    else if (!clientBlocks.has(name) && schemaDrivenClient) warnings.push(issue('EDITOR_SCHEMA_SERVER_BLOCK_HIDDEN', `Server block [${name}] is not exposed by this editor definition.`, { block: name }));

    for (const [name] of clientMarks) if (!serverMarks.has(name)) errors.push(issue('EDITOR_SCHEMA_CLIENT_MARK_UNSUPPORTED', `Client mark [${name}] is not registered by the server schema.`, { mark: name }));
    for (const [name] of serverMarks) if (!clientMarks.has(name) && input.strictClient === true && schemaDrivenClient) warnings.push(issue('EDITOR_SCHEMA_SERVER_MARK_HIDDEN', `Server mark [${name}] is not exposed by this editor definition.`, { mark: name }));

    if (publisherBlocks.size) for (const [name] of clientBlocks) if (!publisherBlocks.has(name)) errors.push(issue('EDITOR_SCHEMA_PUBLISHER_BLOCK_MISSING', `Publisher does not declare support for block [${name}].`, { block: name }));
    const renderers = input.publisher?.renderers || {};
    for (const format of requiredFormats) {
      if (input.requireExplicitRenderers === true && renderers[format] !== true && typeof renderers[format] !== 'string') {
        errors.push(issue('EDITOR_SCHEMA_PUBLISHER_FORMAT_MISSING', `Publisher does not declare a [${format}] renderer.`, { format }));
      }
    }

    return Object.freeze({ ok: errors.length === 0, errors: Object.freeze(errors), warnings: Object.freeze(warnings), summary: Object.freeze({ serverBlocks: serverBlocks.size, clientBlocks: clientBlocks.size, serverMarks: serverMarks.size, clientMarks: clientMarks.size }) });
  }
}

function issue(code, message, details) { return Object.freeze({ code, message, details: Object.freeze({ ...(details || {}) }) }); }
export default EditorSchemaParityValidator;
