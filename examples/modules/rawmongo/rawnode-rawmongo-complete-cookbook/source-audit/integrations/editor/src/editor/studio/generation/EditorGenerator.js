'use strict';

import path from 'node:path';
import { readFile, rm } from 'node:fs/promises';
import { atomicWrite, kebab, normalizeRelative, pascal, resolveInside, title } from '../support/index.js';

export class EditorGenerator {
  constructor(options = {}) {
    this.root = path.resolve(options.root || process.cwd());
    this.generation = options.generation || null;
    this.paths = {
      definitions: options.definitionsPath || 'app/Editors/Definitions',
      blocks: options.blocksPath || 'app/Editors/Blocks',
      marks: options.marksPath || 'app/Editors/Marks',
      workflows: options.workflowsPath || 'app/Editors/Workflows',
      policies: options.policiesPath || 'app/Editors/Policies',
      publishers: options.publishersPath || 'app/Editors/Publishers',
      listeners: options.listenersPath || 'app/Editors/Listeners',
      views: options.viewsPath || 'resources/views/editor',
      clients: options.clientsPath || 'resources/assets/js/editor/app',
      stories: options.storiesPath || 'resources/editor/stories',
      tests: options.testsPath || 'tests/Editor',
    };
  }

  async makeEditor(name, options = {}) {
    const naming = editorName(name, options);
    const plan = this.plan(`make:editor:${naming.className}`, { generator: 'make:editor', definition: naming.id });
    this.write(plan, `${this.paths.definitions}/${naming.relativeClass}.js`, definitionTemplate(naming, options), options);
    if (options.view || options.all) {
      this.write(plan, `${this.paths.views}/studio/${naming.view}.rnv`, studioViewTemplate(naming), options);
      this.write(plan, `${this.paths.views}/preview/${naming.view}.rnv`, previewViewTemplate(naming), options);
      this.write(plan, `${this.paths.views}/published/${naming.view}.rnv`, publishedViewTemplate(naming), options);
    }
    if (options.client || options.all) this.write(plan, `${this.paths.clients}/definitions/${naming.className}Client.js`, clientTemplate(naming, options), options);
    if (options.workflow || options.all) this.write(plan, `${this.paths.workflows}/${naming.base}Workflow.js`, workflowTemplate(naming), options);
    if (options.policy || options.all) this.write(plan, `${this.paths.policies}/${naming.base}Policy.js`, policyTemplate(naming), options);
    if (options.publisher || options.publish || options.all) this.write(plan, `${this.paths.publishers}/${naming.base}Publisher.js`, publisherTemplate(naming), options);
    if (options.listener || options.all) this.write(plan, `${this.paths.listeners}/Publish${naming.base}.js`, listenerTemplate(naming, options), options);
    if (options.story || options.all) this.write(plan, `${this.paths.stories}/${naming.view}/default.js`, storyTemplate(naming, options), options);
    if (options.test || options.all) this.write(plan, `${this.paths.tests}/${naming.className}.test.js`, testTemplate(naming), options);
    if (options.all) {
      this.write(plan, `${this.paths.views}/layouts/studio.rnv`, layoutTemplate(), { ...options, overwrite: false });
      this.write(plan, `${this.paths.views}/layouts/published.rnv`, publishedLayoutTemplate(), { ...options, overwrite: false });
    }
    return plan.execute({ dryRun: options.dryRun === true, diff: options.diff !== false });
  }

  async makeBlock(name, options = {}) { const naming = simpleName(name, 'Block'); const plan = this.plan(`make:editor-block:${naming.className}`); this.write(plan, `${this.paths.blocks}/${naming.relativeClass}.js`, blockTemplate(naming), options); this.write(plan, `${this.paths.clients}/blocks/${naming.className}Client.js`, blockClientTemplate(naming), options); return plan.execute({ dryRun: options.dryRun === true, diff: options.diff !== false }); }
  async makeMark(name, options = {}) { const naming = simpleName(name, 'Mark'); const plan = this.plan(`make:editor-mark:${naming.className}`); this.write(plan, `${this.paths.marks}/${naming.relativeClass}.js`, markTemplate(naming), options); this.write(plan, `${this.paths.clients}/marks/${naming.className}Client.js`, markClientTemplate(naming), options); return plan.execute({ dryRun: options.dryRun === true, diff: options.diff !== false }); }
  async makeView(name, options = {}) { const naming = editorName(name, options); const plan = this.plan(`make:editor-view:${naming.view}`); const type = options.type || options.format || 'studio'; const template = type === 'published' ? publishedViewTemplate(naming) : type === 'preview' ? previewViewTemplate(naming) : studioViewTemplate(naming); this.write(plan, `${this.paths.views}/${type}/${naming.view}.rnv`, template, options); return plan.execute({ dryRun: options.dryRun === true, diff: options.diff !== false }); }
  async makeClient(name, options = {}) { const naming = editorName(name, options); const plan = this.plan(`make:editor-client:${naming.className}`); this.write(plan, `${this.paths.clients}/definitions/${naming.className}Client.js`, clientTemplate(naming, options), options); return plan.execute({ dryRun: options.dryRun === true, diff: options.diff !== false }); }
  async makeWorkflow(name, options = {}) { const naming = simpleName(name, 'Workflow'); const plan = this.plan(`make:editor-workflow:${naming.className}`); this.write(plan, `${this.paths.workflows}/${naming.relativeClass}.js`, genericWorkflowTemplate(naming), options); return plan.execute({ dryRun: options.dryRun === true, diff: options.diff !== false }); }
  async makePolicy(name, options = {}) { const naming = simpleName(name, 'Policy'); const plan = this.plan(`make:editor-policy:${naming.className}`); this.write(plan, `${this.paths.policies}/${naming.relativeClass}.js`, genericPolicyTemplate(naming), options); return plan.execute({ dryRun: options.dryRun === true, diff: options.diff !== false }); }
  async makePublisher(name, options = {}) { const naming = simpleName(name, 'Publisher'); const plan = this.plan(`make:editor-publisher:${naming.className}`); this.write(plan, `${this.paths.publishers}/${naming.relativeClass}.js`, genericPublisherTemplate(naming), options); return plan.execute({ dryRun: options.dryRun === true, diff: options.diff !== false }); }
  async makeStory(definition, story = 'default', options = {}) { const naming = editorName(definition, options); const plan = this.plan(`make:editor-story:${naming.id}:${story}`); this.write(plan, `${this.paths.stories}/${naming.view}/${kebab(story)}.js`, storyTemplate(naming, { ...options, story }), options); return plan.execute({ dryRun: options.dryRun === true, diff: options.diff !== false }); }
  async makePlugin(name, options = {}) { const naming = simpleName(name, 'Plugin'); const plan = this.plan(`make:editor-plugin:${naming.className}`); this.write(plan, `${this.paths.clients}/plugins/${naming.relativeClass}.js`, pluginTemplate(naming), options); return plan.execute({ dryRun: options.dryRun === true, diff: options.diff !== false }); }
  async makeListener(name, options = {}) { const naming = simpleName(name, ''); const plan = this.plan(`make:editor-listener:${naming.className}`); this.write(plan, `${this.paths.listeners}/${naming.relativeClass}.js`, genericListenerTemplate(naming, options), options); return plan.execute({ dryRun: options.dryRun === true, diff: options.diff !== false }); }

  plan(name, metadata = {}) { return this.generation?.plan ? this.generation.plan(name, { metadata }) : new LocalPlan(this.root, name, metadata); }
  write(plan, relative, content, options = {}) { const target = this.generation?.path ? this.generation.path(relative) : resolveInside(this.root, relative); plan.write(target, content, { overwrite: options.force === true || options.overwrite === true }); return plan; }
}

class LocalPlan {
  constructor(root, name, metadata) { this.root = root; this.name = name; this.metadata = metadata; this.operations = []; }
  write(target, content, options = {}) { this.operations.push({ target: path.resolve(target), relative: path.relative(this.root, target).split(path.sep).join('/'), content: String(content), options }); return this; }
  async execute(options = {}) {
    const inspected = [];
    for (const operation of this.operations) { let before = null; try { before = await readFile(operation.target, 'utf8'); } catch (error) { if (error.code !== 'ENOENT') throw error; } inspected.push({ ...operation, before, exists: before != null, action: before == null ? 'create' : 'replace' }); }
    if (options.dryRun) return { ok: true, dryRun: true, name: this.name, metadata: this.metadata, count: inspected.length, operations: inspected.map((entry) => ({ relative: entry.relative, action: entry.action, diff: options.diff === false ? '' : simpleDiff(entry.before || '', entry.content, entry.relative) })) };
    const applied = [];
    try { for (const entry of inspected) { if (entry.exists && entry.options.overwrite !== true) { const error = new Error(`File already exists: ${entry.relative}`); error.code = 'EEXIST'; throw error; } await atomicWrite(entry.target, entry.content); applied.push(entry); } return { ok: true, dryRun: false, name: this.name, count: applied.length, operations: applied.map((entry) => ({ relative: entry.relative, action: entry.action })) }; }
    catch (error) { for (const entry of applied.reverse()) { if (entry.exists) await atomicWrite(entry.target, entry.before); else await rm(entry.target, { force: true }); } throw error; }
  }
}

function editorName(input, options = {}) { const relative = normalizeRelative(String(input || 'ArticleEditor').replace(/\.js$/i, '')); const parts = relative.split('/'); let className = pascal(parts.pop()); if (!className.endsWith('Editor')) className += 'Editor'; const namespaces = parts.map(pascal); const base = className.replace(/Editor$/, ''); const id = kebab(options.id || base); return { className, base, id, view: kebab(options.view || base), mode: String(options.mode || 'block'), relativeClass: [...namespaces, className].join('/'), display: title(base), namespaces }; }
function simpleName(input, suffix) { const relative = normalizeRelative(String(input || `Custom${suffix}`).replace(/\.js$/i, '')); const parts = relative.split('/'); let className = pascal(parts.pop()); if (suffix && !className.endsWith(suffix)) className += suffix; return { className, base: suffix ? className.slice(0, -suffix.length) : className, relativeClass: [...parts.map(pascal), className].join('/'), id: kebab(className), display: title(className) }; }

function definitionTemplate(n, o) { const collaborative = n.mode === 'collaborative' || o.realtime || o.comments || o.presence; return `'use strict';\n\nimport { EditorDefinition, EditorVariableContract, EditorWorkflowContract, EditorPublisherContract } from '#editor';\n\nexport default class ${n.className} extends EditorDefinition {\n  static id = '${n.id}';\n  static version = 1;\n  static mode = '${collaborative ? 'collaborative' : n.mode}';\n  static schemaVersion = 1;\n  static title = '${escapeJs(n.display)}';\n\n  description() { return '${escapeJs(`${n.display} editing experience.`)}'; }\n\n  blocks() { return ['paragraph', 'heading', 'quote', 'code', 'image']; }\n  marks() { return ['bold', 'italic', 'code', 'link']; }\n\n  variables() {\n    return EditorVariableContract.create({\n      'author.name': EditorVariableContract.optional('string', { max: 200 }),\n      'tenant.name': EditorVariableContract.optional('string', { max: 200 }),\n      'publication.url': EditorVariableContract.optional('url'),\n    });\n  }\n\n  workflow() {\n    return EditorWorkflowContract.create({\n      initial: 'draft',\n      publishStates: ['approved'],\n    });\n  }\n\n  publisher() {\n    return EditorPublisherContract.create({\n      view: 'editor::published.${n.view}',\n      formats: ['html', 'markdown', 'text', 'json'],\n      requireWorkflow: true,\n      integrity: true,\n    });\n  }\n\n  collaboration() { return { enabled: ${collaborative}, presence: ${!!(o.presence || collaborative)}, offline: ${o.offline !== false}, replay: true }; }\n  comments() { return { enabled: ${!!(o.comments || collaborative)}, persistent: true, anchors: ['document', 'block', 'range'] }; }\n  preview() { return { view: 'editor::preview.${n.view}', formats: ['html', 'markdown', 'text', 'json'] }; }\n\n  initialDocument() {\n    return {\n      title: '${escapeJs(n.display)}',\n      status: 'draft',\n      blocks: [\n        { type: 'heading', level: 1, children: [{ text: '${escapeJs(n.display)}' }] },\n        { type: 'paragraph', children: [{ text: 'Begin writing here.' }] },\n      ],\n      meta: { definition: '${n.id}', definitionVersion: 1 },\n    };\n  }\n}\n`; }
function clientTemplate(n) { return `'use strict';\n\nexport const definition = Object.freeze({\n  id: '${n.id}',\n  version: 1,\n  mode: '${n.mode}',\n  blocks: ['paragraph', 'heading', 'quote', 'code', 'image'],\n  marks: ['bold', 'italic', 'code', 'link'],\n  toolbar: ['history.undo', 'history.redo', 'mark.bold', 'mark.italic', 'block.link', 'studio.insert'],\n  panels: ['outline', 'block', 'document', 'comments', 'history', 'workflow', 'presence', 'preview'],\n});\n\nexport default definition;\n`; }
function studioViewTemplate(n) { return `<raw-editor-studio data-definition="${n.id}" data-document-id="{{ document.id }}">\n  <raw-editor document-id="{{ document.id }}" endpoint="{{ endpoint }}" realtime="true" realtime-url="{{ realtimeUrl }}" actor-id="{{ actor.id }}"></raw-editor>\n</raw-editor-studio>\n`; }
function previewViewTemplate(n) { return `@extends('editor::layouts.preview')\n@section('title', document.title ?? '${escapeJs(n.display)}')\n@section('content')\n{!! content !!}\n@endsection\n`; }
function publishedViewTemplate(n) { return `@extends('editor::layouts.published')\n@section('title', publication.metadata.title ?? '${escapeJs(n.display)}')\n@section('content')\n{!! content !!}\n@endsection\n`; }
function layoutTemplate() { return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{{ title ?? 'RawNode Editor Studio' }}</title></head><body><main>@yield('content')</main></body></html>\n`; }
function publishedLayoutTemplate() { return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{{ title }}</title></head><body><article class="published-document">@yield('content')</article></body></html>\n`; }
function workflowTemplate(n) { return `'use strict';\nimport { EditorWorkflowContract } from '#editor';\nexport default class ${n.base}Workflow extends EditorWorkflowContract { constructor(){ super({ initial:'draft', publishStates:['approved'] }); } }\n`; }
function policyTemplate(n) { return `'use strict';\nexport default class ${n.base}Policy {\n  async view(context){ return !!context.actorId; }\n  async update(context){ return !!context.actorId; }\n  async publish(context){ return Array.isArray(context.roles) && context.roles.some((role)=>['editor','publisher','admin'].includes(role)); }\n}\n`; }
function publisherTemplate(n) { return `'use strict';\nimport { EditorPublisherContract } from '#editor';\nexport default class ${n.base}Publisher extends EditorPublisherContract { constructor(){ super({ view:'editor::published.${n.view}', formats:['html','markdown','text','json'], integrity:true }); } }\n`; }
function listenerTemplate(n, o) { return `'use strict';\nexport default class Publish${n.base} {\n  static event = '${escapeJs(o.event || `${n.id}:publish-requested`)}';\n  constructor(app){ this.app=app; }\n  async handle(payload={}){ return this.app.resolve('editor.studio').publish(payload.documentId,{ definition:'${n.id}', reason:payload.reason||'event', context:payload.context||{} }); }\n}\n`; }
function storyTemplate(n, o) { const story = kebab(o.story || 'default'); return `'use strict';\nexport default function ${pascal(story)}Story(){ return {\n  document:{ id:'${n.id}-${story}', title:'${escapeJs(n.display)}', version:1, status:'draft', blocks:[{ id:'heading-1', type:'heading', level:1, children:[{text:'${escapeJs(n.display)}'}] },{ id:'paragraph-1', type:'paragraph', children:[{text:'A deterministic RawNode Editor Studio story.'}] }], meta:{ definition:'${n.id}', definitionVersion:1 } },\n  variables:{ author:{name:'Ada Lovelace'}, tenant:{name:'RawNode'} },\n  context:{ actorId:'story-author', tenantId:'story-tenant', workspaceId:'story-workspace' },\n  metadata:{ scenario:'${story}' }\n}; }\n`; }
function testTemplate(n) { return `'use strict';\nimport test from 'node:test';\nimport assert from 'node:assert/strict';\nimport ${n.className} from '../../app/Editors/Definitions/${n.relativeClass}.js';\n\ntest('${n.className} exposes the EditorDefinition contract',()=>{ const definition=new ${n.className}(); const value=definition.describe(); assert.equal(value.id,'${n.id}'); assert.equal(value.mode,'${n.mode}'); assert.ok(value.blocks.length); });\n`; }
function blockTemplate(n) { return `'use strict';\nexport default class ${n.className} {\n  static type='${kebab(n.base)}';\n  register(schema){ schema.block(${n.className}.type,{ version:1, capabilities:['text'], normalize(block){ return { ...block, type:${n.className}.type, children:Array.isArray(block.children)?block.children:[{text:''}] }; }, render(block,{ escapeHtml }){ const text=(block.children||[]).map((leaf)=>leaf.text||'').join(''); return '<div class="editor-block-${kebab(n.base)}">'+escapeHtml(text)+'</div>'; } }); }\n}\n`; }
function blockClientTemplate(n) { return `'use strict';\nexport default Object.freeze({ name:'${kebab(n.base)}', group:'content', text:true, attrs:{} });\n`; }
function markTemplate(n) { return `'use strict';\nexport default class ${n.className} { static type='${kebab(n.base)}'; register(schema){ schema.mark(${n.className}.type,{ priority:100, inclusive:true }); } }\n`; }
function markClientTemplate(n) { return `'use strict';\nexport default Object.freeze({ name:'${kebab(n.base)}', attrs:{} });\n`; }
function genericWorkflowTemplate(n) { return `'use strict';\nimport { EditorWorkflowContract } from '#editor';\nexport default class ${n.className} extends EditorWorkflowContract { constructor(){ super({ initial:'draft', publishStates:['approved'] }); } }\n`; }
function genericPolicyTemplate(n) { return `'use strict';\nexport default class ${n.className} { async view(context){ return !!context.actorId; } async update(context){ return !!context.actorId; } async publish(context){ return !!context.actorId; } }\n`; }
function genericPublisherTemplate(n) { return `'use strict';\nimport { EditorPublisherContract } from '#editor';\nexport default class ${n.className} extends EditorPublisherContract { constructor(){ super({ formats:['html','markdown','text','json'], integrity:true }); } }\n`; }
function pluginTemplate(n) { return `'use strict';\nexport default Object.freeze({ name:'${kebab(n.base)}', version:'1.0.0', capabilities:['editor'], async install(context){ return context; }, async destroy(){} });\n`; }
function genericListenerTemplate(n, o) { return `'use strict';\nexport default class ${n.className} { static event='${escapeJs(o.event || 'editor:document:updated')}'; constructor(app){this.app=app;} async handle(payload={}){ return { ok:true, event:${n.className}.event, documentId:payload.documentId||null }; } }\n`; }
function escapeJs(value) { return String(value || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\r?\n/g, '\\n'); }
function simpleDiff(before, after, relative) { if (before === after) return ''; return `--- a/${relative}\n+++ b/${relative}\n@@\n-${String(before).slice(0, 500)}\n+${String(after).slice(0, 500)}\n`; }
export default EditorGenerator;
