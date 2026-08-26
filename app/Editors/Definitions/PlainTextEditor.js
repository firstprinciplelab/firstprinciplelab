'use strict';
import { EditorDefinition, EditorVariableContract, EditorWorkflowContract, EditorPublisherContract } from '#editor';

export default class PlainTextEditor extends EditorDefinition {
  static id = 'plain-text';
  static version = 1;
  static mode = 'plain-text';
  static schemaVersion = 1;
  static title = 'Plain Text Editor';
  description() { return 'Plain Text Editor editing experience.'; }
  blocks() { return []; }
  marks() { return []; }
  variables() { return EditorVariableContract.create({
      'author.name': EditorVariableContract.optional('string', { max: 200 }),
      'tenant.name': EditorVariableContract.optional('string', { max: 200 }),
      'publication.url': EditorVariableContract.optional('url')
  }); }
  workflow() { return EditorWorkflowContract.create({ initial: 'draft', publishStates: ['approved'], requireReason: true }); }
  publisher() { return EditorPublisherContract.create({ view: 'editor::published.plain-text', formats: ['html','markdown','text','json'], requireWorkflow: true, integrity: true }); }
  collaboration() { return { enabled: false, presence: false, offline: false, replay: true }; }
  comments() { return { enabled: false, persistent: true, anchors: ['document','block','range'] }; }
  preview() { return { view: 'editor::preview.plain-text', formats: ['html','markdown','text','json'] }; }
  client() { return { module: 'resources/assets/js/editor/app/definitions/PlainTextEditorClient.js', panels: ['outline','block','definition','comments','history','workflow','presence','preview'] }; }
  initialDocument() { return { title: 'Plain Text Editor', status: 'draft', blocks: [{ id:'heading-1', type:'heading', level:1, children:[{text:'Plain Text Editor'}] },{ id:'paragraph-1', type:'paragraph', children:[{text:'Begin writing here.'}] }], meta: { definition:'plain-text', definitionVersion:1 } }; }
}
