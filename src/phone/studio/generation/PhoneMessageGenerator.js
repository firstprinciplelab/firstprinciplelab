'use strict';

import path from 'node:path';
import { readFile, rm } from 'node:fs/promises';
import { PhoneStudioConfigurationError } from '../errors/PhoneStudioError.js';
import {
  assertNoSymlinkEscape,
  atomicWrite,
  ensureInside,
  fileExists,
  kebab,
  normalizeRelative,
  pascal,
  title,
} from '../support/index.js';

export class PhoneMessageGenerator {
  constructor(options = {}) {
    this.root = path.resolve(options.root || process.cwd());
    this.generation = options.generation || null;
    this.paths = Object.freeze({
      messages: options.messagesPath || 'app/Phone/Messages',
      policies: options.policiesPath || 'app/Phone/Policies',
      inbound: options.inboundPath || 'app/Phone/Inbound',
      listeners: options.listenersPath || 'app/Listeners',
      views: options.viewsPath || 'resources/views/phone',
      stories: options.storiesPath || 'resources/phone/stories',
      tests: options.testsPath || 'tests/Phone',
    });
  }

  async makeMessage(name, options = {}) {
    const naming = normalizeMessageName(name, options);
    const all = options.all === true;
    const writes = [[`${this.paths.messages}/${naming.type}/${naming.relativeClass}.js`, messageTemplate(naming, options)]];
    if (all || options.policy === true) writes.push([`${this.paths.policies}/${naming.policyClass}.js`, policyTemplate(naming)]);
    if (all || options.listener === true) writes.push([`${this.paths.listeners}/Send${naming.className}.js`, listenerTemplate(naming)]);
    if (all || options.view === true || options.markdown === true) writes.push(...await this.messageViewWrites(naming, options));
    if (all || options.story === true) {
      for (const story of storyNamesFor(naming.category)) writes.push([`${this.paths.stories}/${naming.slug}/${story}.js`, storyTemplate(naming, story)]);
    }
    if (all || options.test === true) writes.push([`${this.paths.tests}/${naming.className}.test.js`, testTemplate(naming)]);
    return await this.execute(`make:phone-message:${naming.className}`, writes, options);
  }

  async makeView(name, options = {}) {
    const slug = kebab(name);
    if (!slug) throw new PhoneStudioConfigurationError('Phone view name is required.');
    const formats = options.all === true ? ['sms', 'markdown', 'mms-caption'] : [String(options.format || options.channel || 'sms').toLowerCase()];
    const supported = new Set(['sms', 'markdown', 'mms-caption']);
    for (const format of formats) if (!supported.has(format)) throw new PhoneStudioConfigurationError(`Unsupported phone view format [${format}].`);
    const writes = formats.map((format) => [
      `${this.paths.views}/${slug}/${format === 'markdown' ? 'sms.md' : `${format}.rnv`}`,
      viewTemplate(slug, format, options.category || options.type || 'transactional'),
    ]);
    return await this.execute(`make:phone-view:${slug}`, writes, options);
  }

  async makeLayout(name = 'transactional', options = {}) {
    const slug = kebab(name);
    return await this.execute(`make:phone-layout:${slug}`, [[`${this.paths.views}/layouts/${slug}.rnv`, layoutTemplate(slug)]], options);
  }

  async makeComponent(name, options = {}) {
    const slug = kebab(name);
    if (!slug) throw new PhoneStudioConfigurationError('Phone component name is required.');
    return await this.execute(`make:phone-component:${slug}`, [[`${this.paths.views}/components/${slug}.rnv`, componentTemplate(slug)]], options);
  }

  async makeStory(definition, story = 'default', options = {}) {
    const naming = normalizeMessageName(definition, options);
    const storySlug = kebab(story || 'default');
    return await this.execute(`make:phone-story:${naming.slug}:${storySlug}`, [[`${this.paths.stories}/${naming.slug}/${storySlug}.js`, storyTemplate(naming, storySlug)]], options);
  }

  async makeInbound(name, options = {}) {
    const raw = pascal(name);
    if (!raw) throw new PhoneStudioConfigurationError('Inbound handler name is required.');
    const className = raw.endsWith('Handler') ? raw : `${raw}Handler`;
    return await this.execute(`make:phone-inbound:${className}`, [[`${this.paths.inbound}/${className}.js`, inboundTemplate(className, options.keyword)]], options);
  }

  async makePolicy(name, options = {}) {
    const naming = normalizeMessageName(name, options);
    return await this.execute(`make:phone-policy:${naming.policyClass}`, [[`${this.paths.policies}/${naming.policyClass}.js`, policyTemplate(naming)]], options);
  }

  async makeListener(name, options = {}) {
    const raw = pascal(name);
    if (!raw) throw new PhoneStudioConfigurationError('Phone listener name is required.');
    const className = raw.endsWith('Listener') ? raw : `${raw}Listener`;
    return await this.execute(`make:phone-listener:${className}`, [[`${this.paths.listeners}/${className}.js`, genericListenerTemplate(className, options.event)]], options);
  }

  async messageViewWrites(naming, options = {}) {
    const writes = [
      [`${this.paths.views}/${naming.slug}/sms.rnv`, viewTemplate(naming.slug, 'sms', naming.category)],
      [`${this.paths.views}/${naming.slug}/sms.md`, viewTemplate(naming.slug, 'markdown', naming.category)],
    ];
    if (options.channel === 'mms' || options.mms === true || options.all === true) writes.push([`${this.paths.views}/${naming.slug}/mms-caption.rnv`, viewTemplate(naming.slug, 'mms-caption', naming.category)]);
    const layout = `${this.paths.views}/layouts/${naming.layout}.rnv`;
    const absolute = ensureInside(this.root, path.join(this.root, normalizeRelative(layout)), 'phone layout');
    if (options.force === true || !await fileExists(absolute)) writes.unshift([layout, layoutTemplate(naming.layout)]);
    return writes;
  }

  async execute(label, writes, options = {}) {
    const normalizedWrites = [];
    for (const [relative, content] of writes) {
      const normalized = normalizeRelative(relative);
      const absolute = ensureInside(this.root, path.join(this.root, normalized), 'generated phone file');
      await assertNoSymlinkEscape(this.root, absolute);
      normalizedWrites.push([normalized, String(content)]);
    }
    if (this.generation?.plan && typeof this.generation.write === 'function') {
      const plan = this.generation.plan(label, { metadata: { generator: label.split(':').slice(0, 2).join(':'), module: 'phone.studio' } });
      for (const [relative, content] of normalizedWrites) this.generation.write(plan, relative, content, { overwrite: options.force === true, force: options.force === true, mode: 0o644 });
      return await plan.execute({ dryRun: options.dryRun === true, diff: options.diff !== false });
    }
    return await executeLocalPlan(this.root, label, normalizedWrites, options);
  }
}

export function normalizeMessageName(name, options = {}) {
  const rawName = String(name || '').replace(/\\/g, '/').trim();
  if (!rawName || rawName.includes('\0') || path.posix.isAbsolute(rawName)) {
    throw new PhoneStudioConfigurationError('Phone message name is invalid.', { code: 'PHONE_GENERATION_NAME_INVALID' });
  }
  const rawParts = rawName.split('/');
  if (rawParts.some((part) => part === '.' || part === '..')) {
    throw new PhoneStudioConfigurationError('Phone message name may not contain traversal segments.', { code: 'PHONE_GENERATION_PATH_TRAVERSAL' });
  }
  const parts = rawParts.filter(Boolean);
  if (!parts.length) throw new PhoneStudioConfigurationError('Phone message name is required.');
  const raw = pascal(parts.pop());
  const className = raw.endsWith('Message') ? raw : `${raw}Message`;
  const namespaces = parts.map(pascal);
  const category = String(options.category || options.type || 'transactional').toLowerCase();
  const type = categoryType(category);
  const slug = kebab(className.replace(/Message$/, ''));
  return {
    className,
    relativeClass: [...namespaces, className].join('/'),
    namespaces,
    type,
    category,
    channel: String(options.channel || 'sms').toLowerCase(),
    queued: options.queued === true,
    slug,
    human: title(className.replace(/Message$/, '')),
    policyClass: `${className}Policy`,
    layout: category === 'verification' ? 'verification' : category === 'security' ? 'security' : category === 'marketing' ? 'marketing' : category === 'operational' ? 'operational' : 'transactional',
  };
}
function categoryType(value) { const map = { transactional: 'Transactional', verification: 'Verification', security: 'Security', notification: 'Notifications', notifications: 'Notifications', marketing: 'Marketing', operational: 'Operational' }; return map[value] || pascal(value || 'Transactional'); }
function storyNamesFor(category) { if (category === 'verification') return ['default', 'expiring', 'expired']; return ['default', 'long-name', 'unicode-name', 'multiple-segments']; }

async function executeLocalPlan(root, label, writes, options) {
  const changes = [];
  for (const [relative, content] of writes) {
    const absolute = ensureInside(root, path.join(root, relative), 'generated phone file');
    const before = await fileExists(absolute) ? await readFile(absolute, 'utf8') : null;
    if (before !== null && options.force !== true) throw new PhoneStudioConfigurationError(`File already exists: ${relative}`, { code: 'PHONE_GENERATION_TARGET_EXISTS' });
    changes.push({ relative, absolute, before, content, action: before === null ? 'create' : 'replace' });
  }
  if (options.dryRun === true) return { ok: true, dryRun: true, name: label, count: changes.length, operations: changes.map((change) => ({ relative: change.relative, action: change.action, diff: options.diff === false ? '' : simpleDiff(change.before || '', change.content, change.relative) })) };
  const applied = [];
  try { for (const change of changes) { await atomicWrite(change.absolute, change.content, { mode: 0o644 }); applied.push(change); } }
  catch (error) { for (const change of applied.reverse()) { if (change.before === null) await rm(change.absolute, { force: true }); else await atomicWrite(change.absolute, change.before, { mode: 0o644 }); } throw error; }
  return { ok: true, dryRun: false, name: label, count: changes.length, operations: changes.map((change) => ({ relative: change.relative, action: change.action })) };
}

function messageTemplate(n, options) {
  const useMarkdown = options.markdown === true && options.view !== true;
  const contentReference = useMarkdown
    ? `      markdown: 'phone::${n.slug}.sms',`
    : `      view: 'phone::${n.slug}.sms',`;
  const variableBlock = n.category === 'verification'
    ? `        verificationCode: 'required|string|sensitive',
        expiresInMinutes: { type: 'number', nullable: true, min: 1, max: 60, default: 10 },`
    : `        'user.name': { type: 'string', required: true, max: 120 },
        message: { type: 'string', nullable: true, max: 4000 },
        reference: { type: 'string', nullable: true, max: 120 },
        url: { type: 'url', nullable: true, sensitive: false },`;
  const expiration = n.category === 'verification' || n.category === 'security'
    ? "  expiresAt() { return this.data.expiresAt || new Date(Date.now() + 10 * 60_000); }\n"
    : '';

  return `'use strict';

import {
  PhoneMessageDefinition,
  PhoneEnvelope,
  PhoneContent,
  PhoneMessagePolicy,
} from '#phone/studio/index.js';

export default class ${n.className} extends PhoneMessageDefinition {
  static category = '${escapeJs(n.category)}';
  static channel = '${escapeJs(n.channel)}';
  static queued = ${n.queued ? 'true' : 'false'};

  envelope() {
    return PhoneEnvelope.create({
      channel: '${escapeJs(n.channel)}',
      to: this.data.to,
      from: this.data.from || null,
      provider: this.data.provider || null,
      media: this.data.media || [],
    });
  }

  content() {
    return PhoneContent.create({
${contentReference}
      layout: 'phone::layouts.${n.layout}',
      data: this.data,
      maxSegments: ${n.category === 'verification' ? 1 : 3},
    });
  }

  variables() {
    return {
      unknown: 'allow',
      variables: {
${variableBlock}
      },
    };
  }

  policy() {
    return PhoneMessagePolicy.create({
      category: '${escapeJs(n.category)}',
      maxSegments: ${n.category === 'verification' ? 1 : 3},
      requireIdempotency: true,
      requireExpiration: ${n.category === 'verification' || n.category === 'security' ? 'true' : 'false'},
      allowLinks: ${n.category === 'verification' ? 'false' : 'true'},
    });
  }

  idempotencyKey() { return this.data.idempotencyKey || null; }
${expiration}}
`;
}

function policyTemplate(n) {
  return `'use strict';

import { PhoneMessagePolicy } from '#phone/studio/index.js';

export default class ${n.policyClass} {
  evaluate() {
    return PhoneMessagePolicy.create({
      category: '${n.category}',
      maxSegments: ${n.category === 'verification' ? 1 : 3},
      requireIdempotency: true,
      requireExpiration: ${n.category === 'verification' || n.category === 'security' ? 'true' : 'false'},
      allowLinks: ${n.category === 'verification' ? 'false' : 'true'},
    });
  }
}
`;
}

function listenerTemplate(n) {
  return `'use strict';

export default class Send${n.className} {
  constructor(app) { this.app = app; }

  async handle(event) {
    const studio = this.app.resolve('phone.studio');
    return await studio.queueNamed('${n.className}', {
      ...(event?.data || {}),
      to: event?.to,
      idempotencyKey: event?.idempotencyKey,
    });
  }
}
`;
}

function genericListenerTemplate(className, event = 'phone:message:requested') {
  return `'use strict';

export default class ${className} {
  static event = '${escapeJs(event || 'phone:message:requested')}';

  constructor(app) { this.app = app; }

  async handle(payload) { return payload; }
}
`;
}

function inboundTemplate(className, keyword = 'HELP') {
  return `'use strict';

export default class ${className} {
  static keyword = '${escapeJs(keyword || 'HELP')}';

  constructor(app) { this.app = app; }

  async handle(message, context = {}) {
    return {
      handled: true,
      reply: 'We received your message. A team member will respond shortly.',
      messageId: message?.id || null,
    };
  }
}
`;
}

function layoutTemplate(name) {
  return String(name).toLowerCase() === 'marketing'
    ? `{{ content }}\n\nReply STOP to opt out.\n`
    : `{{ content }}\n`;
}

function componentTemplate(name) { return `{{ value ?? '' }}\n`; }

function viewTemplate(slug, format, category = 'transactional') {
  const kind = String(category || 'transactional').toLowerCase();

  if (kind === 'verification') {
    if (format === 'markdown') {
      return `---\ncategory: verification\nchannel: sms\nmaxSegments: 1\n---\n\nRawNode code: **[[verificationCode]]**. It expires in [[expiresInMinutes]] minutes. Do not share this code.\n`;
    }
    if (format === 'mms-caption') return `Verification code {{ verificationCode }}\n`;
    return `RawNode code: {{ verificationCode }}. It expires in {{ expiresInMinutes ?? 10 }} minutes. Do not share this code.\n`;
  }

  if (format === 'markdown') {
    return `---\ncategory: ${kind}\nchannel: sms\nmaxSegments: 3\n---\n\n# ${title(slug)}\n\nHi [[user.name]],\n\n[[message]]\n\n[[url]]\n`;
  }
  if (format === 'mms-caption') {
    return `${title(slug)} — {{ message ?? 'Open the attached media for details.' }}\n`;
  }
  return `${title(slug)}\n\nHi {{ user.name }}, {{ message ?? 'your RawNode notification is ready.' }}\n{{ url ?? '' }}\n`;
}

function storyTemplate(n, story) {
  const name = story === 'long-name'
    ? 'Alexandria-Cassandra Montgomery-Wellington'
    : story === 'unicode-name'
      ? 'Élodie 世界'
      : 'Ada';
  const message = story === 'multiple-segments'
    ? 'This intentionally long message demonstrates deterministic multi-segment analysis. '.repeat(5).trim()
    : `${n.human} is ready.`;

  if (n.category === 'verification') {
    const expired = story === 'expired';
    const minutes = story === 'expiring' ? 1 : 10;
    return `'use strict';

export default {
  data: {
    to: '+12025550198',
    verificationCode: '123456',
    expiresInMinutes: ${minutes},
    idempotencyKey: '${n.slug}-${story}-v1',
    expiresAt: new Date(Date.now() ${expired ? '- 60_000' : `+ ${minutes} * 60_000`}).toISOString(),
  },
  expected: { story: '${story}', expired: ${expired ? 'true' : 'false'} },
};
`;
  }

  const consent = n.category === 'marketing'
    ? "  consent: { granted: true, source: 'generated-story' },\n"
    : '';
  return `'use strict';

export default {
  data: {
    to: '+12025550198',
    user: { name: '${escapeJs(name)}' },
    message: '${escapeJs(message)}',
    reference: 'RN-1024',
    url: 'https://example.test/phone/${n.slug}',
    idempotencyKey: '${n.slug}-${story}-v1',
    expiresAt: new Date(Date.now() + 10 * 60_000).toISOString(),
  },
${consent}  expected: { story: '${story}' },
};
`;
}

function testTemplate(n) {
  const data = n.category === 'verification'
    ? `{ to: '+12025550198', verificationCode: '123456', idempotencyKey: 'test-v1' }`
    : `{ to: '+12025550198', user: { name: 'Ada' }, idempotencyKey: 'test-v1' }`;
  return `'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import ${n.className} from '../../app/Phone/Messages/${n.type}/${n.relativeClass}.js';

test('${n.className} exposes the Phone Studio definition contract', async () => {
  const message = new ${n.className}(${data});
  const context = await message.resolveContext();
  assert.equal(context.name, '${n.className}');
  assert.equal(context.category, '${n.category}');
});
`;
}

function simpleDiff(before, after, name) { const oldLines = String(before).split('\n'); const newLines = String(after).split('\n'); const output = [`--- a/${name}`, `+++ b/${name}`]; const max = Math.max(oldLines.length, newLines.length); for (let index = 0; index < max; index++) { if (oldLines[index] === newLines[index]) continue; if (oldLines[index] !== undefined) output.push(`-${oldLines[index]}`); if (newLines[index] !== undefined) output.push(`+${newLines[index]}`); } return output.join('\n'); }
function escapeJs(value) { return String(value ?? '').replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\r/g, '\\r').replace(/\n/g, '\\n'); }

export default PhoneMessageGenerator;
