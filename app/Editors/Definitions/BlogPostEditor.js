'use strict';
import { EditorDefinition, EditorVariableContract, EditorWorkflowContract, EditorPublisherContract } from '#editor';

export default class BlogPostEditor extends EditorDefinition {
  static id = 'blog-post';
  static version = 1;
  static mode = 'block';
  static schemaVersion = 1;
  static title = 'Blog Post Editor';
  description() { return 'Blog Post Editor editing experience.'; }
  blocks() { return ["paragraph", "heading", "quote", "code", "image"]; }
  marks() { return ["bold", "italic", "code", "link"]; }
  variables() { return EditorVariableContract.create({
      'author.name': EditorVariableContract.optional('string', { max: 200 }),
      'tenant.name': EditorVariableContract.optional('string', { max: 200 }),
      'publication.url': EditorVariableContract.optional('url')
  }); }
  workflow() { return EditorWorkflowContract.create({ initial: 'draft', publishStates: ['approved'], requireReason: true }); }
  publisher() { return EditorPublisherContract.create({ view: 'editor::published.blog-post', formats: ['html','markdown','text','json'], requireWorkflow: true, integrity: true }); }
  collaboration() { return { enabled: false, presence: false, offline: false, replay: true }; }
  comments() { return { enabled: true, persistent: true, anchors: ['document','block','range'] }; }
  preview() { return { view: 'editor::preview.blog-post', formats: ['html','markdown','text','json'] }; }
  client() { return { module: 'resources/assets/js/editor/app/definitions/BlogPostEditorClient.js', panels: ['outline','block','definition','comments','history','workflow','presence','preview'] }; }
  initialDocument() { return { title: 'Blog Post Editor', status: 'draft', blocks: [{ id:'heading-1', type:'heading', level:1, children:[{text:'Blog Post Editor'}] },{ id:'paragraph-1', type:'paragraph', children:[{text:'Begin writing here.'}] }], meta: { definition:'blog-post', definitionVersion:1 } }; }
}
