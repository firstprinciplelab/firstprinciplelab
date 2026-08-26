// src/rawnode-live/src/component/ComponentRegistry.js
'use strict';

import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

function norm(name) {
  return String(name || '').trim();
}

export class ComponentRegistry {
  constructor() {
    this._map = new Map(); // name -> class
  }

  register(name, ComponentClass) {
    const key = norm(name);
    if (!key) throw new Error('Component name required');
    if (typeof ComponentClass !== 'function') throw new Error('Component class required');
    this._map.set(key, ComponentClass);
    return this;
  }

  resolve(name) {
    const key = norm(name);
    const C = this._map.get(key);
    if (!C) throw new Error(`Live component not registered: ${key}`);
    return C;
  }

  has(name) {
    return this._map.has(norm(name));
  }

  list() {
    return Array.from(this._map.keys());
  }

  /**
   * Optional: discover components from a directory (ESM dynamic import).
   * Convention: each file exports default class.
   */
  async autoRegisterFromDir(dirAbs, { prefix = '' } = {}) {
    const entries = await readdir(dirAbs, { withFileTypes: true });
    for (const ent of entries) {
      if (!ent.isFile()) continue;
      if (!ent.name.endsWith('.js')) continue;

      const full = path.join(dirAbs, ent.name);
      const mod = await import(pathToFileURL(full).href);
      const C = mod?.default;
      if (typeof C !== 'function') continue;

      const base = ent.name.replace(/\.js$/i, '');
      const key = prefix ? `${prefix}.${base}` : base;
      this.register(key, C);
    }
    return this;
  }
}
