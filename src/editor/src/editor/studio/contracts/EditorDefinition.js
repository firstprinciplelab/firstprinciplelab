'use strict';

import EditorVariableContract from './EditorVariableContract.js';
import EditorWorkflowContract from './EditorWorkflowContract.js';
import EditorPublisherContract from './EditorPublisherContract.js';
import EditorBlockDefinition from './EditorBlockDefinition.js';
import EditorMarkDefinition from './EditorMarkDefinition.js';
import { deepFreeze, deepMerge, kebab } from '../support/index.js';
import { EditorStudioValidationError } from '../errors/EditorStudioError.js';

export const EDITOR_DEFINITION_MODES = Object.freeze(['plain-text', 'markdown', 'block', 'structured', 'template', 'collaborative']);

export class EditorDefinition {
  constructor(data = {}, context = {}) {
    this.data = data && typeof data === 'object' ? data : {};
    this.context = context && typeof context === 'object' ? context : {};
  }

  id() { return this.constructor.id || kebab(this.constructor.name.replace(/Editor$/, '')); }
  version() { return Number(this.constructor.version || 1); }
  mode() { return this.constructor.mode || 'block'; }
  schemaVersion() { return Number(this.constructor.schemaVersion || 1); }
  title() { return this.constructor.title || this.constructor.name.replace(/Editor$/, '').replace(/([a-z])([A-Z])/g, '$1 $2'); }
  description() { return this.constructor.description || ''; }
  blocks() { return ['paragraph', 'heading', 'quote', 'code', 'image']; }
  marks() { return ['bold', 'italic', 'code', 'link']; }
  toolbar() { return ['history.undo', 'history.redo', 'mark.bold', 'mark.italic', 'block.link', 'studio.insert']; }
  commands() { return []; }
  variables() { return EditorVariableContract.create({}); }
  workflow() { return EditorWorkflowContract.create({}); }
  publisher() { return EditorPublisherContract.create({ view: `editor::published.${this.id()}` }); }
  collaboration() { return { enabled: this.mode() === 'collaborative', presence: true, offline: true, replay: true }; }
  comments() { return { enabled: this.mode() === 'collaborative', persistent: true, anchors: ['block', 'range'] }; }
  preview() { return { view: `editor::preview.${this.id()}`, formats: ['html', 'markdown', 'text', 'json'] }; }
  client() { return { module: `resources/assets/js/editor/app/definitions/${this.constructor.name}Client.js`, panels: ['outline', 'block', 'document', 'comments', 'history', 'workflow', 'presence', 'preview'] }; }
  security() { return { allowRawHtml: false, allowDataImages: false, requireAuthentication: true, requireMembership: this.mode() === 'collaborative' }; }
  limits() { return {}; }
  metadata() { return {}; }
  initialDocument() { return { title: this.title(), blocks: [{ type: 'paragraph', children: [{ text: '' }] }], meta: { definition: this.id(), definitionVersion: this.version() } }; }

  describe() {
    const mode = String(this.mode()).toLowerCase();
    if (!EDITOR_DEFINITION_MODES.includes(mode)) throw new EditorStudioValidationError(`Unknown editor definition mode [${mode}].`, { code: 'EDITOR_DEFINITION_MODE_INVALID' });
    const variables = EditorVariableContract.create(this.variables());
    const workflow = EditorWorkflowContract.create(this.workflow());
    const publisher = EditorPublisherContract.create(this.publisher());
    const blocks = (this.blocks() || []).map((item) => EditorBlockDefinition.create(item));
    const marks = (this.marks() || []).map((item) => EditorMarkDefinition.create(item));
    const description = {
      id: String(this.id()),
      className: this.constructor.name,
      title: String(this.title()),
      description: String(this.description()),
      version: this.version(),
      mode,
      schemaVersion: this.schemaVersion(),
      blocks,
      marks,
      toolbar: Object.freeze(Array.from(new Set((this.toolbar() || []).map(String)))),
      commands: deepFreeze([...(this.commands() || [])]),
      variables,
      workflow,
      publisher,
      collaboration: deepFreeze(deepMerge({ enabled: false, presence: false, offline: false, replay: true }, this.collaboration() || {})),
      comments: deepFreeze(deepMerge({ enabled: false, persistent: true, anchors: ['block'] }, this.comments() || {})),
      preview: deepFreeze(deepMerge({ view: null, formats: ['html', 'markdown', 'text', 'json'] }, this.preview() || {})),
      client: deepFreeze(deepMerge({ module: null, panels: [] }, this.client() || {})),
      security: deepFreeze(deepMerge({ allowRawHtml: false, allowDataImages: false, requireAuthentication: true, requireMembership: false }, this.security() || {})),
      limits: deepFreeze({ ...(this.limits() || {}) }),
      metadata: deepFreeze({ ...(this.metadata() || {}) }),
      initialDocument: deepFreeze(deepMerge({}, this.initialDocument() || {})),
    };
    return deepFreeze(description);
  }

  toJSON() { return this.describe(); }
}

export default EditorDefinition;
