'use strict';
import { EditorDefinition, EditorVariableContract, EditorWorkflowContract, EditorPublisherContract } from '#editor';

export default class TechnicalArticleEditor extends EditorDefinition {
  static id = 'technical-article';
  static version = 1;
  static mode = 'block';
  static schemaVersion = 1;
  static title = 'Technical Article Editor';
  description() { return 'Technical Article Editor editing experience.'; }
  blocks() { return ["paragraph", "heading", "quote", "code", "image"]; }
  marks() { return ["bold", "italic", "code", "link"]; }
  variables() { return EditorVariableContract.create({
      'author.name': EditorVariableContract.optional('string', { max: 200 }),
      'tenant.name': EditorVariableContract.optional('string', { max: 200 }),
      'publication.url': EditorVariableContract.optional('url')
  }); }
  workflow() { return EditorWorkflowContract.create({ initial: 'draft', publishStates: ['approved'], requireReason: true }); }
  publisher() { return EditorPublisherContract.create({ view: 'editor::published.technical-article', formats: ['html','markdown','text','json'], requireWorkflow: true, integrity: true }); }
  collaboration() { return { enabled: true, presence: true, offline: true, replay: true }; }
  comments() { return { enabled: true, persistent: true, anchors: ['document','block','range'] }; }
  preview() { return { view: 'editor::preview.technical-article', formats: ['html','markdown','text','json'] }; }
  client() { return { module: 'resources/assets/js/editor/app/definitions/TechnicalArticleEditorClient.js', panels: ['outline','block','definition','comments','history','workflow','presence','preview'] }; }
  initialDocument() { return { title: 'Technical Article Editor', status: 'draft', blocks: [{ id:'heading-1', type:'heading', level:1, children:[{text:'Technical Article Editor'}] },{ id:'paragraph-1', type:'paragraph', children:[{text:'Begin writing here.'}] }], meta: { definition:'technical-article', definitionVersion:1 } }; }
}
