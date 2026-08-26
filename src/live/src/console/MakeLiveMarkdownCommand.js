'use strict';

import path from 'node:path';
import { mkdir, open, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';

export class MakeLiveMarkdownCommand {
  constructor(app) {
    this.app = app;
    this.signature = 'make:live-markdown {name}';
    this.description = 'Create a RawNode Live component backed by a canonical .md RawNode View.';
  }

  async handle(...received) {
    const argv = normalizeArgv(received.length ? received : process.argv.slice(2));
    const flags = parseFlags(argv);
    const rawName = positional(argv)[0];
    if (!rawName) throw commandError('Component name is required.', 'LIVE_MARKDOWN_GENERATOR_NAME_REQUIRED');

    const className = normalizeClassName(rawName);
    const kebab = toKebab(className);
    const root = path.resolve(this.app?.rootPath || this.app?.basePath || process.cwd());
    const componentDirectory = path.resolve(root, String(flags.componentDir || 'app/Live'));
    const viewName = String(flags.view || `live.${kebab}`).replace(/\.md$/i, '');
    const format = flags.docs === true || String(flags.format || '').toLowerCase() === 'docs' ? 'docs' : 'markdown';
    const trust = normalizeTrust(flags.trust || 'application');
    const componentFile = path.join(componentDirectory, `${className}.js`);
    const viewFile = path.resolve(root, 'resources/views', ...viewName.split('.')) + '.md';
    const force = flags.force === true;
    const dryRun = flags.apply !== true;

    const writes = [
      { file: componentFile, content: componentSource({ className, kebab, viewName, format, trust }) },
      { file: viewFile, content: markdownSource({ className, kebab, format }) },
    ];

    const plan = [];
    for (const entry of writes) {
      const exists = await isFile(entry.file);
      if (exists && !force) {
        plan.push({ file: entry.file, action: 'skip', reason: 'exists' });
        continue;
      }
      plan.push({ file: entry.file, action: exists ? 'replace' : 'create' });
    }

    if (!dryRun) {
      for (let index = 0; index < writes.length; index++) {
        if (plan[index].action === 'skip') continue;
        await writeAtomic(writes[index].file, writes[index].content, { replace: force });
      }
    }

    return {
      ok: plan.every((entry) => entry.action !== 'skip'),
      dryRun,
      className,
      view: { name: viewName, format, trust, extension: '.md' },
      plan,
      note: dryRun ? 'Dry-run only. Re-run with --apply to write files.' : 'RawNode Live Markdown component created.',
    };
  }
}

function componentSource({ className, kebab, viewName, format, trust }) {
  return `'use strict';\n\nimport { LiveComponent, action } from '#live';\n\nexport default class ${className} extends LiveComponent {\n  static key = ${JSON.stringify(kebab)};\n  static view = {\n    name: ${JSON.stringify(viewName)},\n    format: ${JSON.stringify(format)},\n    trust: ${JSON.stringify(trust)},\n    options: { toc: ${format === 'docs' ? 'true' : 'false'}, components: true },\n  };\n  static explicitActions = true;\n  static actions = { increment: action(), decrement: action(), reset: action() };\n\n  async mount(props = {}) {\n    await super.mount({ count: Number(props.count || 0), step: Number(props.step || 1) });\n  }\n\n  increment() { this.state.count += this.state.step; }\n  decrement() { this.state.count -= this.state.step; }\n  reset() { this.state.count = 0; }\n}\n`;
}

function markdownSource({ className, kebab, format }) {
  return `---\ntitle: ${className}\ntoc: ${format === 'docs' ? 'true' : 'false'}\n---\n\n# ${className}\n\nCurrent value: **[[count]]**\n\n<div class="rn-live-actions" data-rn-key="${kebab}-actions">\n  <button type="button" rn-click="decrement">−</button>\n  <button type="button" rn-click="increment">+</button>\n  <button type="button" rn-click="reset">Reset</button>\n</div>\n`;
}

function normalizeArgv(received) {
  const flattened = received.flat(Infinity).filter((entry) => entry != null).map(String);
  const commandIndex = flattened.findIndex((entry) => entry === 'make:live-markdown');
  return commandIndex === -1 ? flattened : flattened.slice(commandIndex + 1);
}

function positional(argv) {
  const output = [];
  for (let index = 0; index < argv.length; index++) {
    const value = argv[index];
    if (!value.startsWith('--')) output.push(value);
    else if (!value.includes('=') && argv[index + 1] && !argv[index + 1].startsWith('--')) index++;
  }
  return output;
}

function parseFlags(argv) {
  const output = Object.create(null);
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index];
    if (!arg.startsWith('--')) continue;
    const equals = arg.indexOf('=');
    if (equals !== -1) {
      output[toCamel(arg.slice(2, equals))] = arg.slice(equals + 1);
      continue;
    }
    const key = toCamel(arg.slice(2));
    const next = argv[index + 1];
    if (next && !next.startsWith('--')) {
      output[key] = next;
      index++;
    } else output[key] = true;
  }
  return output;
}

function normalizeClassName(value) {
  const parts = String(value || '').replace(/\.js$/i, '').split(/[\\/._\-\s]+/).filter(Boolean);
  const name = parts.map((part) => part.charAt(0).toUpperCase() + part.slice(1).replace(/[^A-Za-z0-9_$]/g, '')).join('');
  if (!/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(name)) throw commandError('Component name is invalid.', 'LIVE_MARKDOWN_GENERATOR_NAME_INVALID');
  return name;
}

function toKebab(value) {
  return String(value).replace(/([a-z0-9])([A-Z])/g, '$1-$2').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase();
}

function toCamel(value) {
  return String(value).replace(/-([a-z])/g, (_match, letter) => letter.toUpperCase());
}

function normalizeTrust(value) {
  const trust = String(value || '').trim().toLowerCase();
  if (!['application', 'tenant', 'untrusted'].includes(trust)) throw commandError(`Unknown Markdown trust profile: ${trust}.`, 'LIVE_MARKDOWN_TRUST_INVALID');
  return trust;
}

async function isFile(file) {
  try { return (await stat(file)).isFile(); }
  catch { return false; }
}

async function writeAtomic(file, content, options = {}) {
  await mkdir(path.dirname(file), { recursive: true });
  if (!options.replace) {
    const handle = await open(file, 'wx');
    try { await handle.writeFile(content, 'utf8'); }
    finally { await handle.close(); }
    return;
  }
  const temporary = `${file}.${process.pid || 0}.${randomBytes(6).toString('hex')}.tmp`;
  try {
    await writeFile(temporary, content, { encoding: 'utf8', mode: 0o644 });
    await rename(temporary, file);
  } finally {
    await rm(temporary, { force: true }).catch(() => {});
  }
}

function commandError(message, code) {
  return Object.assign(new Error(message), { code, status: 422 });
}

export default MakeLiveMarkdownCommand;
