'use strict';

import { access, readdir, realpath, stat } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { HelperConfigurationError } from '../errors/HelperError.js';

const EXTENSIONS = new Set(['.js', '.mjs']);

/** Deterministic, boot-only discovery for `app/Helpers`. */
export class AppHelperDiscovery {
  constructor(options = {}) {
    this.root = path.resolve(options.root || process.cwd());
    this.paths = (options.paths || ['app/Helpers']).map((entry) => path.resolve(this.root, entry));
    this.recursive = options.recursive !== false;
    this.maxFiles = Math.max(1, Number(options.maxFiles || 1_000));
    this.production = options.production === true;
    this.sequence = 0;
  }

  async discover(options = {}) {
    const files = [];
    const issues = [];
    for (const directory of this.paths) {
      if (!inside(this.root, directory)) {
        issues.push(issue('HELPER_DISCOVERY_OUTSIDE_ROOT', directory, 'Helper discovery path resolves outside the application root.'));
        continue;
      }
      try {
        const canonical = await realpath(directory);
        if (!inside(this.root, canonical)) {
          issues.push(issue('HELPER_DISCOVERY_SYMLINK_OUTSIDE_ROOT', directory, 'Helper discovery path resolves outside the application root through a symbolic link.'));
          continue;
        }
        await this._walk(canonical, files);
      } catch (error) {
        if (error?.code !== 'ENOENT') issues.push(issue('HELPER_DISCOVERY_PATH_FAILED', directory, error.message));
      }
    }

    files.sort((left, right) => left.localeCompare(right));
    const contributors = [];
    for (const file of files) {
      try {
        const url = pathToFileURL(file);
        if (options.reload === true && !this.production) {
          url.searchParams.set('rawnode_helpers_reload', `${Date.now()}-${++this.sequence}`);
        }
        const module = await import(url.href);
        contributors.push(...extractContributors(module, file));
      } catch (error) {
        issues.push(issue('HELPER_DISCOVERY_IMPORT_FAILED', file, error.message));
      }
    }
    return Object.freeze({
      files: Object.freeze(files),
      contributors: Object.freeze(contributors),
      issues: Object.freeze(issues),
      ok: !issues.some((entry) => entry.level === 'error'),
    });
  }

  async _walk(directory, output) {
    if (output.length >= this.maxFiles) {
      throw new HelperConfigurationError(`Helper discovery exceeds ${this.maxFiles} files.`, {
        code: 'HELPER_DISCOVERY_FILE_LIMIT',
      });
    }
    const entries = await readdir(directory, { withFileTypes: true });
    entries.sort((left, right) => left.name.localeCompare(right.name));
    for (const entry of entries) {
      const absolute = path.join(directory, entry.name);
      if (entry.isDirectory()) {
        if (this.recursive) await this._walk(absolute, output);
        continue;
      }
      if (!entry.isFile() || !EXTENSIONS.has(path.extname(entry.name).toLowerCase())) continue;
      const information = await stat(absolute);
      if (!information.isFile()) continue;
      output.push(absolute);
      if (output.length > this.maxFiles) {
        throw new HelperConfigurationError(`Helper discovery exceeds ${this.maxFiles} files.`, {
          code: 'HELPER_DISCOVERY_FILE_LIMIT',
        });
      }
    }
  }
}

function extractContributors(module, file) {
  const output = [];
  const seen = new Set();
  for (const value of [module.default, ...Object.values(module)]) {
    if (!value || seen.has(value)) continue;
    seen.add(value);
    if (isContributor(value) || isDefinitionList(value)) output.push(Object.freeze({ value, file }));
  }
  return output;
}

function isContributor(value) {
  if (typeof value === 'function') {
    return typeof value.prototype?.contribute === 'function'
      || typeof value.prototype?.definitions === 'function'
      || typeof value.contribute === 'function'
      || typeof value.definitions === 'function';
  }
  return typeof value === 'object'
    && (typeof value.contribute === 'function' || typeof value.definitions === 'function');
}

function isDefinitionList(value) {
  return Array.isArray(value)
    && value.every((entry) => entry && typeof entry === 'object' && entry.name && typeof entry.handler === 'function');
}

function inside(root, candidate) {
  const relative = path.relative(root, candidate);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

function issue(code, file, message) {
  return Object.freeze({ code, level: 'error', file, message });
}

export default AppHelperDiscovery;
