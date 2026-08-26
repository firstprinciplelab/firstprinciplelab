'use strict';
import { EditorDefinition, EditorVariableContract, EditorWorkflowContract, EditorPublisherContract } from '#editor';

export default class DocumentationEditor extends EditorDefinition {
  static id = 'documentation';
  static version = 1;
  static mode = 'structured';
  static schemaVersion = 1;
  static title = 'Documentation Editor';
  description() { return 'Documentation Editor editing experience.'; }
  blocks() { return ["paragraph", "heading", "quote", "code", "image"]; }
  marks() { return ["bold", "italic", "code", "link"]; }
  variables() { return EditorVariableContract.create({
      'author.name': EditorVariableContract.optional('string', { max: 200 }),
      'tenant.name': EditorVariableContract.optional('string', { max: 200 }),
      'publication.url': EditorVariableContract.optional('url')
  }); }
  workflow() { return EditorWorkflowContract.create({ initial: 'draft', publishStates: ['approved'], requireReason: true }); }
  publisher() { return EditorPublisherContract.create({ view: 'editor::published.documentation', formats: ['html','markdown','text','json'], requireWorkflow: true, integrity: true }); }
  collaboration() { return { enabled: false, presence: false, offline: false, replay: true }; }
  comments() { return { enabled: true, persistent: true, anchors: ['document','block','range'] }; }
  preview() { return { view: 'editor::preview.documentation', formats: ['html','markdown','text','json'] }; }
  client() { return { module: 'resources/assets/js/editor/app/definitions/DocumentationEditorClient.js', panels: ['outline','block','definition','comments','history','workflow','presence','preview'] }; }
  initialDocument() { return { title: 'Documentation Editor', status: 'draft', blocks: [{ id:'heading-1', type:'heading', level:1, children:[{text:'Documentation Editor'}] },{ id:'paragraph-1', type:'paragraph', children:[{text:'Begin writing here.'}] }], meta: { definition:'documentation', definitionVersion:1 } }; }
}
