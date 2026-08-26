'use strict';

import path from 'node:path';
import { cp, lstat, mkdir, readlink, rm, symlink } from 'node:fs/promises';
import { assertNoSymlinkEscape, ensureInside, exists } from '../support/index.js';
import { StorageStudioConfigurationError } from '../errors/StorageStudioError.js';

export class StorageLinkManager {
  constructor(options = {}) {
    this.root = path.resolve(options.root || process.cwd());
    this.linksResolver = options.linksResolver || (() => options.links || {});
  }

  definitions() {
    const links = this.linksResolver() || {};
    return Object.entries(links).map(([name, item]) => ({ name, ...(item || {}) }));
  }

  get(name = 'storage') {
    const entry = this.definitions().find((item) => item.name === name);
    if (!entry) throw new StorageStudioConfigurationError(`Storage link [${name}] is not configured.`);
    return entry;
  }

  async inspect(name = 'storage') {
    const definition = this.get(name);
    const source = ensureInside(this.root, path.join(this.root, definition.source || 'public/storage'), 'storage link source');
    const target = ensureInside(this.root, path.join(this.root, definition.target || 'public/storage'), 'storage link target');
    let targetType = 'missing';
    let pointsTo = null;
    let healthy = false;
    try {
      const info = await lstat(target);
      targetType = info.isSymbolicLink() ? 'symlink' : info.isDirectory() ? 'directory' : info.isFile() ? 'file' : 'other';
      if (info.isSymbolicLink()) {
        pointsTo = await readlink(target);
        healthy = path.resolve(path.dirname(target), pointsTo) === source && await exists(source);
      } else if (definition.strategy === 'copy') healthy = info.isDirectory() && await exists(source);
    } catch {}
    return { ok: healthy, name, enabled: definition.enabled !== false, strategy: definition.strategy || 'symlink', source: path.relative(this.root, source) || '.', target: path.relative(this.root, target) || '.', url: definition.url || null, targetType, pointsTo, healthy };
  }

  async create(name = 'storage', options = {}) {
    const definition = this.get(name);
    const source = ensureInside(this.root, path.join(this.root, definition.source || 'public/storage'));
    const target = ensureInside(this.root, path.join(this.root, definition.target || 'public/storage'));
    await assertNoSymlinkEscape(this.root, source);
    await assertNoSymlinkEscape(this.root, target);
    if (definition.createSource !== false) await mkdir(source, { recursive: true });
    if (await exists(target)) {
      const current = await this.inspect(name);
      if (current.healthy) return { ...current, unchanged: true };
      if (options.force !== true) throw new StorageStudioConfigurationError(`Storage link target already exists: ${current.target}`);
      await rm(target, { recursive: true, force: true });
    }
    await mkdir(path.dirname(target), { recursive: true });
    const relative = definition.relative !== false ? path.relative(path.dirname(target), source) : source;
    try {
      await symlink(relative, target, process.platform === 'win32' ? 'junction' : 'dir');
      return { ...(await this.inspect(name)), created: true };
    } catch (error) {
      if (definition.copyOnUnsupported !== true && options.copyOnUnsupported !== true) throw error;
      await cp(source, target, { recursive: true, force: false, errorOnExist: false });
      return { ...(await this.inspect(name)), created: true, strategy: 'copy-fallback', warning: 'Copy fallback is not automatically synchronized; include it in storage reconciliation.' };
    }
  }

  async remove(name = 'storage') {
    const definition = this.get(name);
    const target = ensureInside(this.root, path.join(this.root, definition.target || 'public/storage'));
    const info = await this.inspect(name);
    if (info.targetType === 'missing') return { ok: true, removed: false, ...info };
    if (info.targetType !== 'symlink' && definition.strategy !== 'copy') throw new StorageStudioConfigurationError('Refusing to remove a non-link target.');
    await rm(target, { recursive: definition.strategy === 'copy', force: true });
    return { ok: true, removed: true, name, target: info.target };
  }
}

export default StorageLinkManager;
