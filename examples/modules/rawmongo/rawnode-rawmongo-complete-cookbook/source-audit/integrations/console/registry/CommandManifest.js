'use strict';

import { createHash } from 'node:crypto';
import { mkdir, open, readFile, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import { CommandManifestError } from '../errors/ConsoleError.js';

const SCHEMA_VERSION = 3;
const HASH = /^[a-f0-9]{64}$/i;
const DEFAULT_MAX_BYTES = 16 * 1024 * 1024;

function stable(value) {
  if (Array.isArray(value)) return value.map(stable);
  if (!value || typeof value !== 'object') return value;
  const output = {};
  for (const key of Object.keys(value).sort()) output[key] = stable(value[key]);
  return output;
}
function normalizeName(value) { return String(value || '').trim().toLowerCase(); }
function sourceRoot(registry, options) {
  if (options.root) return path.resolve(options.root);
  const app = registry?.app;
  if (typeof app?.rootPath === 'string' && app.rootPath) return path.resolve(app.rootPath);
  try {
    if (typeof app?.basePath === 'function') return path.resolve(app.basePath());
    if (typeof app?.basePath === 'string') return path.resolve(app.basePath);
  } catch {}
  return process.cwd();
}
function portablePath(file, root) {
  if (!file) return null;
  const absolute = path.resolve(file);
  const relative = path.relative(root, absolute);
  if (relative && !relative.startsWith('..') && !path.isAbsolute(relative)) {
    return relative.split(path.sep).join('/');
  }
  if (relative === '') return '.';
  return absolute;
}
function resolveSource(file, root) {
  if (!file) return null;
  return path.isAbsolute(file) ? path.normalize(file) : path.resolve(root, file);
}
function within(root, file) {
  const relative = path.relative(root, file);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}
function serializeMiddleware(values) {
  return values.map((value) => typeof value === 'string' ? value : value?.name || null).filter(Boolean);
}
function serializable(value) {
  if (value == null || ['string', 'number', 'boolean'].includes(typeof value)) return value;
  try { return JSON.parse(JSON.stringify(value)); } catch { return null; }
}

export class CommandManifest {
  static create(registry, options = {}) {
    if (!registry || typeof registry.list !== 'function') {
      throw new CommandManifestError('Console manifest creation requires a command registry.');
    }
    const root = sourceRoot(registry, options);
    const all = registry.list({ includeHidden: true, detailed: true });
    const commands = all.map((meta) => ({
      name: meta.name,
      signature: meta.signature,
      description: meta.description || '',
      namespace: meta.namespace || 'general',
      aliases: [...(meta.aliases || [])],
      hidden: meta.hidden === true,
      deprecated: meta.deprecated || null,
      binding: meta.binding || null,
      sourceFile: meta.sourceFile ? portablePath(meta.sourceFile, root) : null,
      exportName: meta.exportName || null,
      owner: meta.owner || null,
      registrationSource: meta.registrationSource || meta.registration || null,
      priority: meta.priority || 0,
      boot: meta.boot || 'application',
      requires: [...(meta.requires || [])],
      optional: [...(meta.optional || [])],
      providers: [...(meta.providers || [])],
      processMode: meta.processMode || 'finite',
      allowTransportStart: meta.allowTransportStart === true,
      allowTransportAutoStart: meta.allowTransportAutoStart === true,
      allowBackgroundStart: meta.allowBackgroundStart === true,
      allowBackgroundAutoStart: meta.allowBackgroundAutoStart === true,
      middleware: serializeMiddleware(meta.middleware || []),
      outputFormats: [...(meta.outputFormats || [])],
      timeoutMs: meta.timeoutMs || 0,
      invocation: meta.invocation || 'auto',
      destructive: meta.destructive === true,
      lock: serializable(meta.lock),
      input: serializable(meta.input) || {},
      metadata: serializable(meta.metadata) || {},
      loadable: !!meta.binding || !!meta.sourceFile,
    }));
    const unloadable = commands.filter((entry) => !entry.loadable);
    if (options.strictLoadable === true && unloadable.length) {
      throw new CommandManifestError(
        `Console manifest cannot serialize runtime-only commands: ${unloadable.map((entry) => entry.name).join(', ')}.`,
        { commands: unloadable.map((entry) => entry.name) },
      );
    }
    const manifest = {
      schemaVersion: SCHEMA_VERSION,
      generatedAt: new Date().toISOString(),
      profile: options.profile || registry.profile?.name || 'compat',
      revision: registry.revision,
      sourceRoot: '.',
      commandCount: commands.length,
      loadableCount: commands.filter((entry) => entry.loadable).length,
      commands,
    };
    this.validate(manifest, { allowRuntimeOnly: options.strictLoadable !== true });
    return manifest;
  }

  static serialize(manifest) { return `${JSON.stringify(stable(manifest), null, 2)}\n`; }
  static hash(manifest) { return createHash('sha256').update(this.serialize(manifest)).digest('hex'); }

  static validate(manifest, options = {}) {
    if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
      throw new CommandManifestError('Console manifest must be an object.');
    }
    if (![1, 2, SCHEMA_VERSION].includes(manifest.schemaVersion) || !Array.isArray(manifest.commands)) {
      throw new CommandManifestError('Unsupported console manifest schema.', {
        schemaVersion: manifest.schemaVersion,
        supported: [1, 2, SCHEMA_VERSION],
      });
    }
    if (manifest.commandCount != null && Number(manifest.commandCount) !== manifest.commands.length) {
      throw new CommandManifestError('Console manifest command count does not match its command array.', {
        declared: manifest.commandCount,
        actual: manifest.commands.length,
      });
    }

    const names = new Map();
    const aliases = new Map();
    const problems = [];
    for (let index = 0; index < manifest.commands.length; index++) {
      const command = manifest.commands[index];
      const name = normalizeName(command?.name || String(command?.signature || '').split(/\s+/)[0]);
      if (!name) problems.push({ index, code: 'COMMAND_NAME_MISSING' });
      else if (names.has(name)) problems.push({ index, code: 'COMMAND_DUPLICATE', name, previous: names.get(name) });
      else names.set(name, index);
      if (!command?.binding && !command?.sourceFile && options.allowRuntimeOnly !== true) {
        problems.push({ index, code: 'COMMAND_NOT_LOADABLE', name });
      }
      for (const rawAlias of command?.aliases || []) {
        const alias = normalizeName(rawAlias);
        if (!alias || alias === name) continue;
        if (names.has(alias) && alias !== name) problems.push({ index, code: 'ALIAS_COLLIDES_WITH_COMMAND', alias, command: name });
        const owner = aliases.get(alias);
        if (owner && owner !== name) problems.push({ index, code: 'ALIAS_DUPLICATE', alias, command: name, owner });
        else aliases.set(alias, name);
      }
    }
    for (const [alias, owner] of aliases) {
      if (names.has(alias) && alias !== owner) problems.push({ code: 'ALIAS_COLLIDES_WITH_COMMAND', alias, command: owner });
    }
    if (problems.length) throw new CommandManifestError('Console manifest validation failed.', { problems });
    return { ok: true, schemaVersion: manifest.schemaVersion, commandCount: manifest.commands.length };
  }

  static async write(registry, options = {}) {
    const root = sourceRoot(registry, options);
    const file = path.resolve(options.path || path.join(root, 'bootstrap/cache/console-manifest.json'));
    const integrityPath = path.resolve(options.integrityPath || file.replace(/\.json$/i, '') + '.sha256');
    const manifest = this.create(registry, { ...options, root });
    const serialized = this.serialize(manifest);
    const hash = createHash('sha256').update(serialized).digest('hex');
    await mkdir(path.dirname(file), { recursive: true });
    await mkdir(path.dirname(integrityPath), { recursive: true });
    const nonce = `${process.pid}.${Date.now()}.${Math.random().toString(16).slice(2)}`;
    const temporary = `${file}.${nonce}.tmp`;
    const integrityTemporary = `${integrityPath}.${nonce}.tmp`;
    try {
      await atomicStage(temporary, serialized, 0o644);
      await atomicStage(integrityTemporary, `${hash}  ${path.basename(file)}\n`, 0o644);
      await rename(temporary, file);
      await rename(integrityTemporary, integrityPath);
    } catch (cause) {
      throw new CommandManifestError('Could not write the console command manifest atomically.', {
        file, integrityPath,
      }, cause);
    } finally {
      await rm(temporary, { force: true }).catch(() => {});
      await rm(integrityTemporary, { force: true }).catch(() => {});
    }
    return { file, integrityPath, hash, integrity: true, manifest };
  }

  static async load(options = {}) {
    const root = path.resolve(options.root || process.cwd());
    const file = path.resolve(options.path || path.join(root, 'bootstrap/cache/console-manifest.json'));
    const integrityPath = path.resolve(options.integrityPath || file.replace(/\.json$/i, '') + '.sha256');
    const maxBytes = Math.max(1_024, Number(options.maxBytes) || DEFAULT_MAX_BYTES);
    let serialized;
    try { serialized = await readFile(file, 'utf8'); }
    catch (cause) {
      if (cause?.code === 'ENOENT') throw cause;
      throw new CommandManifestError(`Could not read console manifest [${file}].`, { file }, cause);
    }
    if (Buffer.byteLength(serialized) > maxBytes) {
      throw new CommandManifestError(`Console manifest exceeds ${maxBytes} bytes.`, { file, maxBytes });
    }
    const hash = createHash('sha256').update(serialized).digest('hex');
    let expected = null;
    try {
      const candidate = (await readFile(integrityPath, 'utf8')).trim().split(/\s+/)[0] || null;
      expected = candidate && HASH.test(candidate) ? candidate.toLowerCase() : null;
    } catch {}
    const integrity = expected != null && expected === hash;
    if (options.strictIntegrity === true && !expected) {
      throw new CommandManifestError(`Console manifest integrity file is missing for [${file}].`, { file, integrityPath });
    }
    if (options.strictIntegrity === true && !integrity) {
      throw new CommandManifestError(`Console manifest integrity mismatch for [${file}].`, { file, integrityPath, expected, actual: hash });
    }

    let rawManifest;
    try { rawManifest = JSON.parse(serialized); }
    catch (cause) { throw new CommandManifestError(`Console manifest [${file}] is not valid JSON.`, { file }, cause); }
    this.validate(rawManifest, { allowRuntimeOnly: options.allowRuntimeOnly === true });

    const commands = rawManifest.commands.map((command) => {
      const sourceFile = command.sourceFile ? resolveSource(command.sourceFile, root) : null;
      if (sourceFile && options.strictSources === true && !within(root, sourceFile)) {
        throw new CommandManifestError(`Console command source escapes the application root: [${command.sourceFile}].`, {
          command: command.name,
          sourceFile: command.sourceFile,
          root,
        });
      }
      return { ...command, sourceFile };
    });
    const manifest = { ...rawManifest, commands };
    return { file, integrityPath, hash, expected, integrity, manifest, rawManifest, root };
  }
}

async function atomicStage(file, data, mode) {
  const handle = await open(file, 'wx', mode);
  try {
    await handle.writeFile(data, { encoding: 'utf8' });
    await handle.sync();
  } finally { await handle.close(); }
}

export default CommandManifest;
