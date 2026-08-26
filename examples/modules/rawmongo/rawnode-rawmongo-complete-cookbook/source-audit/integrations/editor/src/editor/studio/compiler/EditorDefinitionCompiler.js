'use strict';

import EditorDefinition from '../contracts/EditorDefinition.js';
import EditorSchemaParityValidator from './EditorSchemaParityValidator.js';
import { definitionFingerprint } from './EditorDefinitionFingerprint.js';
import { deepFreeze, stableStringify } from '../support/index.js';
import { EditorStudioValidationError } from '../errors/EditorStudioError.js';

export class EditorDefinitionCompiler {
  constructor(options = {}) {
    this.schemaResolver = options.schemaResolver || (() => null);
    this.parity = options.parity || new EditorSchemaParityValidator();
    this.strict = options.strict !== false;
  }

  compile(input, options = {}) {
    const definition = normalizeDefinition(input, options);
    const described = definition.describe();
    const server = normalizeSchemaSnapshot(options.serverSchema || this.schemaResolver?.());
    const client = normalizeClient(described, options.clientManifest);
    const publisher = normalizePublisher(described);
    const parity = this.parity.validate({ definition: described, server, client, publisher, strictClient: options.strictClient === true, requireExplicitRenderers: options.requireExplicitRenderers === true });
    if (!parity.ok && (options.throw !== false && this.strict)) {
      throw new EditorStudioValidationError(`Editor definition [${described.id}] failed schema parity validation.`, { code: 'EDITOR_DEFINITION_PARITY_FAILED', details: parity });
    }
    const manifest = {
      schemaVersion: 1,
      id: described.id,
      className: described.className,
      title: described.title,
      description: described.description,
      version: described.version,
      mode: described.mode,
      documentSchemaVersion: described.schemaVersion,
      blocks: described.blocks.map((item) => item.toJSON?.() || item),
      marks: described.marks.map((item) => item.toJSON?.() || item),
      toolbar: described.toolbar,
      commands: described.commands,
      variables: described.variables.toJSON?.() || described.variables,
      workflow: described.workflow.toJSON?.() || described.workflow,
      publisher: described.publisher.toJSON?.() || described.publisher,
      collaboration: described.collaboration,
      comments: described.comments,
      preview: described.preview,
      client: { ...described.client, blocks: client.blocks, marks: client.marks },
      security: described.security,
      limits: described.limits,
      metadata: described.metadata,
      initialDocument: described.initialDocument,
      parity,
      serverSchema: server,
    };
    manifest.fingerprint = definitionFingerprint(manifest);
    return deepFreeze(manifest);
  }

  compileMany(definitions = [], options = {}) {
    const output = [];
    const ids = new Set();
    for (const definition of definitions) {
      const compiled = this.compile(definition, options);
      if (ids.has(compiled.id)) throw new EditorStudioValidationError(`Duplicate editor definition id [${compiled.id}].`, { code: 'EDITOR_DEFINITION_DUPLICATE' });
      ids.add(compiled.id);
      output.push(compiled);
    }
    output.sort((a, b) => a.id.localeCompare(b.id));
    const digest = definitionFingerprint({ definitions: output });
    return deepFreeze({ schemaVersion: 1, count: output.length, fingerprint: digest, definitions: output });
  }
}

function normalizeDefinition(input, options) {
  if (input instanceof EditorDefinition) return input;
  if (typeof input === 'function') return new input(options.data || {}, options.context || {});
  if (input && typeof input.describe === 'function') return input;
  throw new EditorStudioValidationError('EditorDefinitionCompiler requires an EditorDefinition instance or class.', { code: 'EDITOR_DEFINITION_INVALID' });
}

function normalizeSchemaSnapshot(schema) {
  if (!schema) return { version: null, compiled: false, blocks: [], marks: [] };
  const snapshot = typeof schema.snapshot === 'function' ? schema.snapshot() : schema;
  return deepFreeze({ version: snapshot?.version ?? null, compiled: snapshot?.compiled === true, blocks: [...(snapshot?.blocks || [])], marks: [...(snapshot?.marks || [])] });
}
function normalizeClient(definition, input) {
  const client = input || definition.client || {};
  const blocks = (client.blocks || definition.blocks || []).map((item) => typeof item === 'string' ? { type: item } : { ...(item.toJSON?.() || item) });
  const marks = (client.marks || definition.marks || []).map((item) => typeof item === 'string' ? { type: item } : { ...(item.toJSON?.() || item) });
  return deepFreeze({ ...client, blocks, marks });
}
function normalizePublisher(definition) {
  const publisher = definition.publisher?.toJSON?.() || definition.publisher || {};
  return deepFreeze({ ...publisher, renderers: Object.fromEntries((publisher.formats || []).map((format) => [format, true])), blocks: definition.blocks.map((item) => item.type || item.name || item) });
}

export function compileDefinitionJson(definition, options = {}) { return stableStringify(new EditorDefinitionCompiler(options).compile(definition, { ...options, throw: false }), 2); }
export default EditorDefinitionCompiler;
