'use strict';
import { EditorDefinition, EditorVariableContract, EditorWorkflowContract, EditorPublisherContract } from '#editor';

export default class EmailTemplateEditor extends EditorDefinition {
  static id = 'email-template';
  static version = 1;
  static mode = 'template';
  static schemaVersion = 1;
  static title = 'Email Template Editor';
  description() { return 'Email Template Editor editing experience.'; }
  blocks() { return ["paragraph", "heading", "quote", "code", "image"]; }
  marks() { return ["bold", "italic", "code", "link"]; }
  variables() { return EditorVariableContract.create({
      'recipient.name': EditorVariableContract.required('string', { max: 200 }),
      'action.url': EditorVariableContract.optional('url'),
      'tenant.name': EditorVariableContract.optional('string', { max: 200 })
  }); }
  workflow() { return EditorWorkflowContract.create({ initial: 'draft', publishStates: ['approved'], requireReason: true }); }
  publisher() { return EditorPublisherContract.create({ view: 'editor::published.email-template', formats: ['html','markdown','text','json'], requireWorkflow: true, integrity: true }); }
  collaboration() { return { enabled: true, presence: true, offline: true, replay: true }; }
  comments() { return { enabled: true, persistent: true, anchors: ['document','block','range'] }; }
  preview() { return { view: 'editor::preview.email-template', formats: ['html','markdown','text','json'] }; }
  client() { return { module: 'resources/assets/js/editor/app/definitions/EmailTemplateEditorClient.js', panels: ['outline','block','definition','comments','history','workflow','presence','preview'] }; }
  initialDocument() { return { title: 'Email Template Editor', status: 'draft', blocks: [{ id:'heading-1', type:'heading', level:1, children:[{text:'Email Template Editor'}] },{ id:'paragraph-1', type:'paragraph', children:[{text:'Begin writing here.'}] }], meta: { definition:'email-template', definitionVersion:1 } }; }
}
