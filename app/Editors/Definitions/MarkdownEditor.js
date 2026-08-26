'use strict';
import { EditorDefinition, EditorVariableContract, EditorWorkflowContract, EditorPublisherContract } from '#editor';

export default class MarkdownEditor extends EditorDefinition {
  static id = 'markdown';
  static version = 1;
  static mode = 'markdown';
  static schemaVersion = 1;
  static title = 'Markdown Editor';
  description() { return 'Markdown Editor editing experience.'; }
  blocks() { return []; }
  marks() { return []; }
  variables() { return EditorVariableContract.create({
      'author.name': EditorVariableContract.optional('string', { max: 200 }),
      'tenant.name': EditorVariableContract.optional('string', { max: 200 }),
      'publication.url': EditorVariableContract.optional('url')
  }); }
  workflow() { return EditorWorkflowContract.create({ initial: 'draft', publishStates: ['approved'], requireReason: true }); }
  publisher() { return EditorPublisherContract.create({ view: 'editor::published.markdown', formats: ['html','markdown','text','json'], requireWorkflow: true, integrity: true }); }
  collaboration() { return { enabled: false, presence: false, offline: false, replay: true }; }
  comments() { return { enabled: false, persistent: true, anchors: ['document','block','range'] }; }
  preview() { return { view: 'editor::preview.markdown', formats: ['html','markdown','text','json'] }; }
  client() { return { module: 'resources/assets/js/editor/app/definitions/MarkdownEditorClient.js', panels: ['outline','block','definition','comments','history','workflow','presence','preview'] }; }
  initialDocument() { return { title: 'Markdown Editor', status: 'draft', blocks: [{ id:'heading-1', type:'heading', level:1, children:[{text:'Markdown Editor'}] },{ id:'paragraph-1', type:'paragraph', children:[{text:'Begin writing here.'}] }], meta: { definition:'markdown', definitionVersion:1 } }; }
}
