'use strict';

import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

function stableObject(value) {
  if (Array.isArray(value)) return value.map(stableObject);
  if (!value || typeof value !== 'object') return value;
  const out = {};
  for (const key of Object.keys(value).sort()) out[key] = stableObject(value[key]);
  return out;
}

function fingerprint(value) {
  return createHash('sha256').update(JSON.stringify(stableObject(value))).digest('hex');
}

function reference(value) {
  if (value == null) return null;
  if (typeof value === 'string' || typeof value === 'symbol') return String(value);
  if (typeof value === 'function') return String(value.providerId || value.id || value.name || '[anonymous]');
  return String(value.id || value.providerId || value.name || value.provider || value);
}

export class ProviderManifest {
  constructor(data = {}) {
    const providers = Array.isArray(data.providers) ? data.providers.map((entry) => ({ ...entry })) : [];
    this.data = {
      schemaVersion: Number(data.schemaVersion || 1),
      generatedAt: data.generatedAt || new Date().toISOString(),
      environment: data.environment || null,
      applicationProfile: data.applicationProfile || 'full',
      providers,
    };
    this.data.fingerprint = fingerprint({
      schemaVersion: this.data.schemaVersion,
      environment: this.data.environment,
      applicationProfile: this.data.applicationProfile,
      providers: this.data.providers,
    });
  }

  static fromManager(manager, options = {}) {
    const rootPath = path.resolve(options.rootPath || manager.rootPath || process.cwd());
    const includeCore = options.includeCore === true;
    const providers = manager.getProviders()
      .filter((definition) => includeCore || !!definition.filePath)
      .map((definition) => ({
        id: String(definition.id),
        name: definition.name,
        exportName: definition.name,
        filePath: definition.filePath
          ? path.relative(rootPath, path.resolve(definition.filePath)).replaceAll(path.sep, '/')
          : null,
        priority: definition.priority,
        deferred: definition.deferred,
        provides: definition.provides ? definition.provides.map(reference) : [],
        capabilities: definition.capabilities.map(reference),
        environments: definition.environments ? definition.environments.slice() : null,
        profiles: definition.profiles.slice(),
        dependsOn: definition.dependsOn.map(reference),
        optionalDependsOn: definition.optionalDependsOn.map(reference),
        before: definition.before.map(reference),
        after: definition.after.map(reference),
        timeoutMs: definition.timeoutMs,
      }))
      .sort((a, b) => a.id.localeCompare(b.id));

    return new ProviderManifest({
      environment: manager.environment,
      applicationProfile: manager.applicationProfile,
      providers,
    });
  }

  static async read(filePath) {
    const source = await readFile(filePath, 'utf8');
    const parsed = JSON.parse(source);
    const manifest = new ProviderManifest(parsed);
    if (parsed.fingerprint && parsed.fingerprint !== manifest.data.fingerprint) {
      const error = new Error(`Provider manifest fingerprint mismatch: ${filePath}`);
      error.code = 'PROVIDER_MANIFEST_FINGERPRINT_MISMATCH';
      throw error;
    }
    return manifest;
  }

  toJSON() {
    return {
      ...this.data,
      providers: this.data.providers.map((entry) => ({ ...entry })),
    };
  }

  async write(filePath, options = {}) {
    const absolute = path.resolve(filePath);
    await mkdir(path.dirname(absolute), { recursive: true });
    const payload = `${JSON.stringify(this.toJSON(), null, options.compact ? 0 : 2)}\n`;
    const temporary = `${absolute}.${process.pid}.${Date.now()}.tmp`;
    await writeFile(temporary, payload, { encoding: 'utf8', mode: options.mode ?? 0o600 });
    await rename(temporary, absolute);
    return absolute;
  }

  async registerInto(manager, options = {}) {
    const rootPath = path.resolve(options.rootPath || manager.rootPath || process.cwd());
    const cacheBust = options.cacheBust === true ? `?v=${Date.now()}` : '';
    let registered = 0;

    for (const entry of this.data.providers) {
      if (!entry.filePath) continue;
      const absolute = path.resolve(rootPath, entry.filePath);
      const moduleValue = await import(`${pathToFileURL(absolute).href}${cacheBust}`);
      let ProviderClass = moduleValue[entry.exportName] || moduleValue.default || null;
      if (typeof ProviderClass !== 'function' || (entry.name && ProviderClass.name !== entry.name)) {
        ProviderClass = Object.values(moduleValue).find((value) => (
          typeof value === 'function'
          && (value.name === entry.name || value.providerId === entry.id || value.id === entry.id)
        )) || ProviderClass;
      }
      if (typeof ProviderClass !== 'function') {
        const error = new Error(`Provider '${entry.id}' could not be loaded from '${entry.filePath}'.`);
        error.code = 'PROVIDER_MANIFEST_EXPORT_MISSING';
        throw error;
      }

      const definition = manager.registerDefinition({
        provider: ProviderClass,
        id: entry.id,
        filePath: absolute,
        priority: entry.priority,
        deferred: entry.deferred,
        provides: entry.provides,
        capabilities: entry.capabilities,
        environments: entry.environments,
        profiles: entry.profiles,
        dependsOn: entry.dependsOn,
        optionalDependsOn: entry.optionalDependsOn,
        before: entry.before,
        after: entry.after,
        timeoutMs: entry.timeoutMs,
      });
      if (definition) registered++;
    }

    return registered;
  }
}

export default ProviderManifest;
