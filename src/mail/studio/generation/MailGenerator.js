'use strict';

const { mkdir, readFile, rm, stat, writeFile } = require('node:fs/promises');
const path = require('node:path');
const {
  atomicWrite,
  ensureInside,
  exists,
  kebab,
  normalizeRelative,
  pascal,
  title,
} = require('../support');

class MailGenerator {
  constructor(options = {}) {
    this.root = path.resolve(options.root || process.cwd());
    this.generation = options.generation || null;
    this.mailablePath = options.mailablePath || 'app/Mail';
    this.viewsPath = options.viewsPath || 'resources/views/mail';
    this.storiesPath = options.storiesPath || 'resources/mail/stories';
    this.testsPath = options.testsPath || 'tests/Mail';
    this.listenersPath = options.listenersPath || 'app/Listeners';
  }

  async makeMail(name, options = {}) {
    const naming = normalizeMailName(name, options);
    const plan = this._plan(`make:mail:${naming.className}`, { generator: 'make:mail', mailable: naming.className });
    const all = options.all === true;
    const formats = new Set(options.formats || []);
    if (all || options.view === true || (!options.markdown && !formats.size)) formats.add('html');
    if (all || options.markdown === true) formats.add('markdown');
    if (all || options.text === true) formats.add('text');
    if (all || options.subject === true) formats.add('subject');
    if (all || options.preheader === true) formats.add('preheader');

    this._write(plan, naming.classPath, mailableTemplate(naming, { ...options, formats }), options);
    for (const format of formats) this._write(plan, viewPath(naming, format, this.viewsPath), viewTemplate(naming, format, options), options);
    if (all || options.story === true) this._write(plan, `${this.storiesPath}/${naming.viewPath}/default.js`, storyTemplate(naming), options);
    if (all || options.test === true) this._write(plan, `${this.testsPath}/${naming.className}.test.js`, testTemplate(naming), options);
    if (all || options.listener === true || options.event) this._write(plan, `${this.listenersPath}/Send${naming.className}.js`, listenerTemplate(naming, options), options);
    if (all || options.layout === true) this._write(plan, `${this.viewsPath}/layouts/transactional.rnv`, layoutTemplate('transactional'), options);
    return await this._execute(plan, options);
  }

  async makeView(name, options = {}) {
    const normalized = normalizeViewName(name);
    const plan = this._plan(`make:mail-view:${normalized.viewPath}`, { generator: 'make:mail-view', view: normalized.viewPath });
    const formats = options.all === true
      ? ['html', 'markdown', 'text', 'subject', 'preheader']
      : [String(options.format || 'html').toLowerCase()];
    for (const format of formats) this._write(plan, `${this.viewsPath}/${normalized.viewPath}/${format === 'markdown' ? 'markdown.md' : `${format}.rnv`}`, viewTemplate(normalized, format, options), options);
    return await this._execute(plan, options);
  }

  async makeLayout(name, options = {}) {
    const slug = kebab(name || 'transactional');
    const plan = this._plan(`make:mail-layout:${slug}`, { generator: 'make:mail-layout', layout: slug });
    this._write(plan, `${this.viewsPath}/layouts/${slug}.rnv`, layoutTemplate(slug), options);
    return await this._execute(plan, options);
  }

  async makeComponent(name, options = {}) {
    const slug = kebab(name);
    const plan = this._plan(`make:mail-component:${slug}`, { generator: 'make:mail-component', component: slug });
    this._write(plan, `${this.viewsPath}/components/${slug}.rnv`, componentTemplate(slug), options);
    return await this._execute(plan, options);
  }

  async makeStory(mailable, story = 'default', options = {}) {
    const naming = normalizeMailName(mailable, options);
    const slug = kebab(story || 'default');
    const plan = this._plan(`make:mail-story:${naming.viewPath}:${slug}`, { generator: 'make:mail-story', mailable: naming.className, story: slug });
    this._write(plan, `${this.storiesPath}/${naming.viewPath}/${slug}.js`, storyTemplate(naming, { story: slug }), options);
    return await this._execute(plan, options);
  }

  _plan(name, metadata) {
    return this.generation?.plan
      ? this.generation.plan(name, { metadata })
      : new LocalGenerationPlan(this.root, name, metadata);
  }

  _write(plan, relative, content, options) {
    const normalized = normalizeRelative(relative);
    if (this.generation?.write) this.generation.write(plan, normalized, content, { overwrite: options.force === true });
    else plan.write(normalized, content, { overwrite: options.force === true });
  }

  async _execute(plan, options) {
    return await plan.execute({ dryRun: options.dryRun === true, diff: options.diff !== false });
  }
}

class LocalGenerationPlan {
  constructor(root, name, metadata) { this.root = path.resolve(root); this.name = name; this.metadata = metadata; this.operations = []; }
  write(relative, content, options = {}) {
    const target = ensureInside(this.root, path.resolve(this.root, relative), 'mail generation target');
    this.operations.push({ type: 'write', target, relative: path.relative(this.root, target).split(path.sep).join('/'), content: String(content), options });
    return this;
  }
  async execute(options = {}) {
    const inspected = [];
    for (const operation of this.operations) {
      let before = null;
      try { before = await readFile(operation.target, 'utf8'); } catch (error) { if (error?.code !== 'ENOENT') throw error; }
      inspected.push({ ...operation, content: undefined, action: before == null ? 'create' : 'replace', exists: before != null, before });
    }
    if (options.dryRun) return { ok: true, dryRun: true, name: this.name, metadata: this.metadata, count: inspected.length, operations: inspected.map(({ before, ...entry }) => ({ ...entry, diff: options.diff === false ? '' : simpleDiff(before || '', this.operations.find((op) => op.target === entry.target).content, entry.relative) })) };
    const applied = [];
    try {
      for (let index = 0; index < this.operations.length; index += 1) {
        const operation = this.operations[index];
        const existing = inspected[index];
        if (existing.exists && operation.options.overwrite !== true) {
          const error = new Error(`File already exists: ${operation.relative}`); error.code = 'EEXIST'; throw error;
        }
        await atomicWrite(operation.target, operation.content);
        applied.push({ operation, existing });
      }
      return { ok: true, dryRun: false, name: this.name, metadata: this.metadata, count: applied.length, operations: applied.map(({ operation, existing }) => ({ relative: operation.relative, action: existing.action })) };
    } catch (error) {
      for (const { operation, existing } of applied.reverse()) {
        if (existing.exists) await atomicWrite(operation.target, existing.before);
        else await rm(operation.target, { force: true });
      }
      throw error;
    }
  }
}

function normalizeMailName(input, options = {}) {
  const raw = normalizeRelative(String(input || 'Mail').replace(/\.js$/i, ''));
  const parts = raw.split('/');
  let base = pascal(parts.pop());
  if (!base.endsWith('Mail')) base += 'Mail';
  const namespaces = parts.map(pascal).filter(Boolean);
  const type = pascal(options.type || 'Transactional');
  const className = base;
  const stem = base.replace(/Mail$/, '');
  const viewSlug = kebab(stem);
  const viewPath = [...parts.map(kebab), viewSlug].filter(Boolean).join('/');
  const classPath = `${options.mailablePath || 'app/Mail'}/${type}/${[...namespaces, className].join('/')}.js`;
  return { raw, className, stem, type, namespaces, viewSlug, viewPath, classPath, displayName: title(stem) };
}

function normalizeViewName(input) {
  const relative = normalizeRelative(String(input || 'mail').replace(/\.(?:rnv|md)$/i, ''));
  const parts = relative.split('/').map(kebab);
  const stem = pascal(parts[parts.length - 1]);
  return { className: `${stem}Mail`, stem, viewSlug: parts[parts.length - 1], viewPath: parts.join('/'), displayName: title(stem) };
}

function viewPath(naming, format, root) { return `${root}/${naming.viewPath}/${format === 'markdown' ? 'markdown.md' : `${format}.rnv`}`; }

function mailableTemplate(naming, options) {
  const formats = options.formats || new Set(['html']);
  const content = [];
  if (formats.has('html')) content.push(`      view: 'mail::${naming.viewPath.replace(/\//g, '.')}.html',`);
  if (formats.has('markdown')) content.push(`      markdown: 'mail::${naming.viewPath.replace(/\//g, '.')}.markdown',`);
  if (formats.has('text')) content.push(`      textView: 'mail::${naming.viewPath.replace(/\//g, '.')}.text',`);
  if (formats.has('subject')) content.push(`      subjectView: 'mail::${naming.viewPath.replace(/\//g, '.')}.subject',`);
  if (formats.has('preheader')) content.push(`      preheaderView: 'mail::${naming.viewPath.replace(/\//g, '.')}.preheader',`);
  if (formats.has('markdown') && !formats.has('html')) content.push(`      layout: 'mail::layouts.transactional',`);
  const category = String(options.type || 'transactional').toLowerCase();
  return `'use strict';\n\nimport MailStudio from '#mail/studio/index.js';\n\nconst { Mailable, MailEnvelope, MailContent, MailVariableContract } = MailStudio;\n\nexport default class ${naming.className} extends Mailable {\n  static category = '${category}';\n  static queued = ${options.queued === true};\n\n  envelope() {\n    return MailEnvelope.create({\n      subject: '${escapeJs(naming.displayName)}',\n      to: this.data.to || null,\n      idempotencyKey: this.data.idempotencyKey || null,\n    });\n  }\n\n  content() {\n    return MailContent.create({\n${content.join('\n')}\n      data: this.data,\n    });\n  }\n\n  variables() {\n    return MailVariableContract.create({\n      'to': MailVariableContract.optional('email'),\n      'user.name': MailVariableContract.required('string', { max: 200 }),\n      'actionUrl': MailVariableContract.optional('url'),\n    });\n  }\n\n  metadata() {\n    return { category: this.category() };\n  }\n}\n`;
}

function viewTemplate(naming, format, options = {}) {
  if (format === 'markdown') return `---\nsubject: "${naming.displayName}"\npreheader: "A message from {{ appName }}"\ncategory: ${String(options.type || 'transactional').toLowerCase()}\n---\n\n# Hello, {{ user.name }}\n\n${naming.displayName}\n\n[Continue]({{ actionUrl }})\n\nThank you,  \n{{ appName }}\n`;
  if (format === 'text') return `Hello, {{ user.name }}\n\n${naming.displayName}\n\n{{ actionUrl }}\n\nThank you,\n{{ appName }}\n`;
  if (format === 'subject') return `${naming.displayName} for {{ user.name }}\n`;
  if (format === 'preheader') return `Open this message to continue with ${naming.displayName}.\n`;
  return `<h1 style="margin:0 0 16px">Hello, {{ user.name }}</h1>\n<p style="margin:0 0 24px">${naming.displayName}</p>\n@if(actionUrl)\n<p><a href="{{ actionUrl }}" style="display:inline-block;padding:12px 20px;background:#111827;color:#ffffff;text-decoration:none;border-radius:6px">Continue</a></p>\n@endif\n`;
}

function layoutTemplate(name) {
  return `<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width,initial-scale=1">\n<title>{{ subject }}</title>\n<style>\nbody{margin:0;background:#f3f4f6;color:#111827} .mail-shell{width:100%;background:#f3f4f6} .mail-card{width:100%;max-width:600px;background:#fff} @media(max-width:620px){.mail-content{padding:24px!important}}\n</style>\n</head>\n<body>\n<table role="presentation" class="mail-shell" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center" style="padding:24px 12px">\n<table role="presentation" class="mail-card" width="600" cellspacing="0" cellpadding="0"><tr><td class="mail-content" style="padding:36px;font-family:Arial,Helvetica,sans-serif;line-height:1.6">\n{!! content !!}\n</td></tr></table>\n</td></tr></table>\n</body>\n</html>\n`;
}

function componentTemplate(name) {
  if (name.includes('button')) return `<a href="{{ href }}" style="display:inline-block;padding:12px 20px;background:{{ color ?? '#111827' }};color:#fff;text-decoration:none;border-radius:6px">{{ $slot }}</a>\n`;
  if (name.includes('divider')) return `<hr style="border:0;border-top:1px solid #e5e7eb;margin:24px 0">\n`;
  if (name.includes('panel')) return `<div style="padding:16px;background:#f9fafb;border:1px solid #e5e7eb;border-radius:8px">{{ $slot }}</div>\n`;
  return `<div class="mail-component mail-component-${name}">\n  {{ $slot }}\n</div>\n`;
}

function storyTemplate(naming, options = {}) {
  return `'use strict';\n\nexport default function ${pascal(options.story || 'default')}Story() {\n  return {\n    data: {\n      appName: process.env.APP_NAME || 'RawNode',\n      to: 'preview@example.test',\n      user: { name: 'Ada Lovelace', email: 'ada@example.test' },\n      actionUrl: 'https://example.test/action',\n      idempotencyKey: '${naming.viewSlug}:preview:default',\n    },\n    context: { locale: 'en', theme: 'default', tenant: null },\n    metadata: { scenario: '${options.story || 'default'}' },\n  };\n}\n`;
}

function testTemplate(naming) {
  return `'use strict';\n\nimport test from 'node:test';\nimport assert from 'node:assert/strict';\nimport ${naming.className} from '../../app/Mail/${naming.type}/${[...naming.namespaces, naming.className].join('/')}.js';\n\ntest('${naming.className} exposes enterprise mailable contracts', async () => {\n  const mail = new ${naming.className}({ user: { name: 'Ada' }, actionUrl: 'https://example.test' });\n  assert.equal(typeof mail.envelope, 'function');\n  assert.equal(typeof mail.content, 'function');\n  assert.equal(typeof mail.variables, 'function');\n  assert.equal((await mail.resolveContext()).category, '${naming.type.toLowerCase()}');\n});\n`;
}

function listenerTemplate(naming, options = {}) {
  const eventName = options.event || `${naming.viewSlug}:requested`;
  return `'use strict';\n\nimport ${naming.className} from '../Mail/${naming.type}/${[...naming.namespaces, naming.className].join('/')}.js';\n\nexport default class Send${naming.className} {\n  static event = '${escapeJs(eventName)}';\n\n  constructor(app) { this.app = app; }\n\n  async handle(payload = {}) {\n    const mail = new ${naming.className}(payload.data || payload, {\n      tenant: payload.tenantId || null,\n      correlationId: payload.correlationId || null,\n    });\n    return await this.app.resolve('mail.studio').queue(mail, {\n      to: payload.to || payload.user?.email,\n      idempotencyKey: payload.idempotencyKey || mail.idempotencyKey(),\n    });\n  }\n}\n`;
}

function escapeJs(value) { return String(value || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\r?\n/g, '\\n'); }
function simpleDiff(before, after, relative) { if (before === after) return ''; return `--- a/${relative}\n+++ b/${relative}\n@@\n-${String(before).slice(0, 500)}\n+${String(after).slice(0, 500)}\n`; }

module.exports = MailGenerator;
module.exports.MailGenerator = MailGenerator;
module.exports.normalizeMailName = normalizeMailName;
