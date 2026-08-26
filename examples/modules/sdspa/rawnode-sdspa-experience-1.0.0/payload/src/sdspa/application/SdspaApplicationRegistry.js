'use strict';

import {
  deepFreeze,
  normalizeRoutePath,
} from './support.js';
import { SdspaAuthoringError } from './SdspaAuthoringError.js';
import { SdspaApplicationDefinition } from './SdspaApplicationDefinition.js';
import { SdspaPageDefinition } from './SdspaPageDefinition.js';
import { SdspaShellDefinition } from './SdspaShellDefinition.js';

export class SdspaApplicationRegistry {
  constructor(options = {}) {
    this.options = {
      maxApplications: Number(options.maxApplications || 256),
      maxShells: Number(options.maxShells || 1_024),
      maxPages: Number(options.maxPages || 50_000),
    };
    this.applications = new Map();
    this.shells = new Map();
    this.pages = new Map();
    this.paths = new Map();
    this.frozen = false;
  }

  registerApplication(value, options = {}) {
    this._assertMutable();
    const definition = SdspaApplicationDefinition.from(value);
    this._register(this.applications, definition.id, definition, 'application', this.options.maxApplications, options);
    return definition;
  }

  registerShell(value, options = {}) {
    this._assertMutable();
    const definition = SdspaShellDefinition.from(value);
    this._register(this.shells, definition.id, definition, 'shell', this.options.maxShells, options);
    this._register(this.shells, definition.view, definition, 'shell', this.options.maxShells, { ...options, alias: true });
    return definition;
  }

  registerPage(value, options = {}) {
    this._assertMutable();
    const definition = SdspaPageDefinition.from(value);
    this._register(this.pages, definition.id, definition, 'page', this.options.maxPages, options);
    const path = normalizeRoutePath(definition.path);
    const existing = this.paths.get(path);
    if (existing && existing.id !== definition.id && options.replace !== true) {
      throw new SdspaAuthoringError(
        `SDSPA page path '${path}' is already owned by '${existing.id}'.`,
        {
          code: 'SDSPA_PAGE_PATH_COLLISION',
          page: definition.id,
          path,
          details: { current: existing.id, incoming: definition.id },
          fix: 'Give one page a different path or use replace:true intentionally.',
        },
      );
    }
    this.paths.set(path, definition);
    return definition;
  }

  application(id) {
    return this.applications.get(String(id || '')) || null;
  }

  shell(id) {
    return this.shells.get(String(id || '')) || null;
  }

  page(id) {
    return this.pages.get(String(id || '')) || null;
  }

  pageForPath(value) {
    return this.paths.get(normalizeRoutePath(value)) || null;
  }

  applicationForPath(value) {
    const path = normalizeRoutePath(value);
    let selected = null;
    for (const application of new Set(this.applications.values())) {
      if (!application.enabled) continue;
      const base = application.basePath;
      if (base !== '/' && path !== base && !path.startsWith(`${base}/`)) continue;
      if (!selected || base.length > selected.basePath.length) selected = application;
    }
    return selected;
  }

  pagesForApplication(id) {
    const key = String(id || '');
    return [...new Set(this.pages.values())]
      .filter((page) => page.application === key)
      .sort((left, right) => left.path.localeCompare(right.path));
  }

  freeze() {
    this.frozen = true;
    return this;
  }

  snapshot() {
    const applications = [...new Set(this.applications.values())]
      .sort((left, right) => left.id.localeCompare(right.id))
      .map((entry) => entry.toJSON());
    const shells = [...new Set(this.shells.values())]
      .sort((left, right) => left.id.localeCompare(right.id))
      .map((entry) => entry.toJSON());
    const pages = [...new Set(this.pages.values())]
      .sort((left, right) => left.path.localeCompare(right.path))
      .map((entry) => entry.toJSON());
    return deepFreeze({
      frozen: this.frozen,
      counts: {
        applications: applications.length,
        shells: shells.length,
        pages: pages.length,
      },
      applications,
      shells,
      pages,
    });
  }

  _register(map, key, value, kind, maximum, options) {
    const normalized = String(key || '').trim();
    if (!normalized) throw new SdspaAuthoringError(`SDSPA ${kind} ID is required.`, { code: `SDSPA_${kind.toUpperCase()}_ID_REQUIRED` });
    const current = map.get(normalized);
    if (!current && map.size >= maximum) {
      throw new SdspaAuthoringError(`SDSPA ${kind} registry exceeds ${maximum} entries.`, { code: `SDSPA_${kind.toUpperCase()}_LIMIT` });
    }
    if (current && current.fingerprint !== value.fingerprint && options.replace !== true && options.alias !== true) {
      throw new SdspaAuthoringError(`Conflicting SDSPA ${kind} '${normalized}'.`, {
        code: `SDSPA_${kind.toUpperCase()}_CONFLICT`,
        details: { current: current.fingerprint, incoming: value.fingerprint },
      });
    }
    map.set(normalized, value);
  }

  _assertMutable() {
    if (this.frozen) {
      throw new SdspaAuthoringError('SDSPA application registry is frozen.', {
        code: 'SDSPA_APPLICATION_REGISTRY_FROZEN',
        fix: 'Compile the production manifest before boot or register definitions before provider boot.',
      });
    }
  }
}

export default SdspaApplicationRegistry;
