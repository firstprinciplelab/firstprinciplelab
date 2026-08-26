'use strict';

import fs from 'node:fs/promises';
import path from 'node:path';
import {
  assertNoSymlinkEscape,
  resolveInside,
  rootOf,
  sha256,
  writeAtomic,
} from './support.js';

function className(value, suffix = '') {
  return `${String(value).replace(/[^A-Za-z0-9]+/g, ' ').trim().split(/\s+/).map((part) => part[0]?.toUpperCase() + part.slice(1)).join('')}${suffix}`;
}
function slug(value) {
  return String(value).replace(/([a-z0-9])([A-Z])/g, '$1-$2').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase();
}

const imports = {
  operation: 'SecurityOperationDefinition',
  baseline: 'SecurityBaselineDefinition',
  control: 'SecurityControlDefinition',
  playbook: 'SecurityPlaybookDefinition',
  exception: 'SecurityExceptionDefinition',
  integration: 'SecurityIntegrationDefinition',
  story: 'SecurityStoryDefinition',
};

export function securityTemplate(kind, name, options = {}) {
  const base = className(name);
  const id = slug(name);
  const Contract = imports[kind];
  if (!Contract) throw new Error(`Unsupported Security generator [${kind}].`);
  const suffix = {
    operation: 'SecurityOperation',
    baseline: 'SecurityBaseline',
    control: 'SecurityControl',
    playbook: 'SecurityPlaybook',
    exception: 'SecurityException',
    integration: 'SecurityIntegration',
    story: 'SecurityStory',
  }[kind];
  const Class = `${base}${suffix}`;
  const common = `'use strict';\n\nimport { ${Contract} } from '#security/operations-studio/contracts.js';\n\n`;
  if (kind === 'operation') return `${common}export default class ${Class} extends ${Contract} {\n  static id = 'security.${id.replaceAll('-', '.')}';\n  static mode = 'apply';\n  static authorization = 'security.operations.apply';\n  static destructive = true;\n  static approval = 'two-person';\n  static input = Object.freeze({ target: Object.freeze({ type: 'identifier', required: true }) });\n  static async apply(input, context = {}) {\n    context.signal?.throwIfAborted?.();\n    return { applied: true, target: input.target };\n  }\n}\n`;
  if (kind === 'baseline') return `${common}export default class ${Class} extends ${Contract} {\n  static id = '${id}';\n  static profile = 'enterprise';\n  static rules = Object.freeze([Object.freeze({ id: '${id}.security-enabled', path: 'runtime.enabled', operator: 'equals', expected: true, severity: 'critical', remediation: 'Enable RawNode Security.' })]);\n}\n`;
  if (kind === 'control') return `${common}export default class ${Class} extends ${Contract} {\n  static id = '${id.replaceAll('-', '.')}';\n  static title = ${JSON.stringify(String(name))};\n  static family = 'application';\n  static severity = 'high';\n}\n`;
  if (kind === 'playbook') return `${common}export default class ${Class} extends ${Contract} {\n  static id = '${id}';\n  static title = ${JSON.stringify(String(name))};\n  static severity = 'high';\n  static steps = Object.freeze([Object.freeze({ id: 'inspect', operation: 'security.posture.inspect', input: Object.freeze({}) })]);\n}\n`;
  if (kind === 'exception') return `${common}export default class ${Class} extends ${Contract} {\n  static id = '${id}';\n  static owner = 'security-team';\n  static reason = 'Document the reason.';\n  static createdAt = new Date().toISOString();\n  static expiresAt = new Date(Date.now() + 7 * 86400000).toISOString();\n}\n`;
  if (kind === 'integration') return `${common}export default class ${Class} extends ${Contract} {\n  static id = '${id}';\n  static module = '${id}';\n  static bindings = Object.freeze([]);\n  static controls = Object.freeze([]);\n  static async probe() { return { ok: true, available: false }; }\n}\n`;
  return `${common}export default class ${Class} extends ${Contract} {\n  static id = '${id}:${slug(options.state || 'default')}';\n  static target = '${id}';\n  static state = Object.freeze({ environment: 'testing' });\n  static expected = Object.freeze({ ok: true });\n}\n`;
}

export class SecurityGenerator {
  constructor(options = {}) {
    this.root = path.resolve(options.root || rootOf(options.app));
    this.allowedRoots = new Set(options.allowedRoots || ['app', 'config', 'resources', 'storage', 'tests']);
  }

  target(relative) {
    const normalized = String(relative).replaceAll('\\', '/').replace(/^\/+/, '');
    const first = normalized.split('/')[0];
    if (!this.allowedRoots.has(first)) throw new Error(`Generation target root [${first}] is not allowed.`);
    return resolveInside(this.root, normalized, 'Security generation target');
  }

  artifact(kind, name, options = {}) {
    const base = className(name);
    const id = slug(name);
    const map = {
      operation: `app/Security/Operations/${base}SecurityOperation.js`,
      baseline: `app/Security/Baselines/${base}SecurityBaseline.js`,
      control: `app/Security/Controls/${base}SecurityControl.js`,
      playbook: `app/Security/Playbooks/${base}SecurityPlaybook.js`,
      exception: `app/Security/Exceptions/${base}SecurityException.js`,
      integration: `app/Security/Integrations/${base}SecurityIntegration.js`,
      story: `resources/security/stories/${id}/${slug(options.state || 'default')}.js`,
    };
    if (!map[kind]) throw new Error(`Unsupported Security generator [${kind}].`);
    return { path: map[kind], content: securityTemplate(kind, name, options) };
  }

  async plan(kind, name, options = {}) {
    const kinds = kind === 'baseline' && options.all
      ? ['baseline', 'control', 'playbook', 'exception', 'integration', 'story']
      : [kind];
    const files = [];
    for (const currentKind of kinds) {
      const artifact = this.artifact(currentKind, name, options);
      const absolute = this.target(artifact.path);
      await assertNoSymlinkEscape(this.root, absolute);
      let current = null;
      try { current = await fs.readFile(absolute, 'utf8'); }
      catch (error) { if (error?.code !== 'ENOENT') throw error; }
      const status = current === null ? 'create' : current === artifact.content ? 'unchanged' : options.force ? 'replace' : 'conflict';
      files.push({
        path: artifact.path,
        absolute,
        content: artifact.content,
        status,
        currentHash: current === null ? null : sha256(current),
        nextHash: sha256(artifact.content),
        current: options.diff ? current : undefined,
        next: options.diff ? artifact.content : undefined,
      });
    }
    return {
      schemaVersion: 1,
      artifact: kind,
      name: String(name),
      dryRun: options.dryRun === true,
      files,
      conflicts: files.filter((file) => file.status === 'conflict').map((file) => file.path),
    };
  }

  async apply(plan) {
    if (plan.conflicts.length) throw new Error(`Security generation conflicts: ${plan.conflicts.join(', ')}`);
    const writes = [];
    try {
      for (const file of plan.files) {
        if (file.status === 'unchanged') continue;
        let backup = null;
        try { backup = await fs.readFile(file.absolute); }
        catch (error) { if (error?.code !== 'ENOENT') throw error; }
        writes.push({ file, backup });
        await writeAtomic(file.absolute, file.content, { mode: 0o644 });
      }
      return { ...plan, applied: true, written: writes.map((entry) => entry.file.path) };
    } catch (error) {
      for (const entry of writes.reverse()) {
        if (entry.backup === null) await fs.rm(entry.file.absolute, { force: true });
        else await writeAtomic(entry.file.absolute, entry.backup, { mode: 0o644 });
      }
      throw error;
    }
  }

  async generate(kind, name, options = {}) {
    const plan = await this.plan(kind, name, options);
    return options.dryRun === true ? plan : this.apply(plan);
  }
}
