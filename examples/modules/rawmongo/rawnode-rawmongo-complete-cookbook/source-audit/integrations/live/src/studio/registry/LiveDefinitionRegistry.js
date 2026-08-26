'use strict';

import path from 'node:path';
import { LiveComponentDefinition } from '../contracts/LiveComponentDefinition.js';
import { importFresh, kebab, listFiles, rootOf } from '../support/index.js';
import { LiveStudioNotFoundError, LiveStudioValidationError } from '../errors/LiveStudioError.js';

function classMetadata(Exported, file) {
  const source = path.relative(process.cwd(), file).replaceAll(path.sep, '/');
  const name = Exported?.name || path.basename(file, path.extname(file));
  const props = Exported?.props || Exported?.properties || {};
  const actions = Exported?.actions || {};
  const listeners = Exported?.listeners || Exported?.events || {};
  const children = Exported?.children || Exported?.components || [];
  return {
    name,
    id: Exported?.key || Exported?.id || kebab(name),
    key: Exported?.key || kebab(name),
    type: Exported?.liveType || Exported?.type || 'component',
    version: Exported?.version || '1.0.0',
    source,
    view: Exported?.view || `live.${kebab(name)}`,
    viewFormat: Exported?.viewFormat,
    stateOwner: Exported?.stateOwner || 'server',
    state: Exported?.statePolicy || (Exported?.shouldPersist ? 'persistent' : 'ephemeral'),
    props,
    actions,
    listeners,
    children,
    room: Exported?.roomPolicy || Exported?.room || {},
    broadcast: typeof Exported?.shouldBroadcast === 'boolean' ? { enabled: Exported.shouldBroadcast } : (Exported?.broadcast || {}),
    persistenceConfig: {
      enabled: Exported?.shouldPersist === true,
      scope: Exported?.persistScope || Exported?.persistence?.scope,
      key: Exported?.persistKey || Exported?.persistence?.key,
      ...(Exported?.persistence || {}),
    },
    companion: Exported?.companion || {},
    layout: Exported?.layout,
    page: Exported?.page || {},
    security: { explicitActions: Exported?.explicitActions !== false, ...(Exported?.security || {}) },
    metadata: Exported?.liveStudio || Exported?.metadata || {},
  };
}

export class LiveDefinitionRegistry {
  constructor({ app = null, root = null, paths = null, strict = true } = {}) {
    this.app = app;
    this.root = rootOf(app, root || process.cwd());
    this.paths = paths || ['app/Http/Live', 'app/Live'];
    this.strict = strict;
    this.byId = new Map();
    this.byName = new Map();
    this.loaded = false;
  }

  register(input, { replace = false } = {}) {
    const definition = input instanceof LiveComponentDefinition ? input : new LiveComponentDefinition(input);
    const keys = [definition.id, definition.key, definition.name, kebab(definition.name)].filter(Boolean);
    const collision = keys.find((key) => this.byId.has(String(key).toLowerCase()) || this.byName.has(String(key).toLowerCase()));
    if (collision && !replace) throw new LiveStudioValidationError(`Duplicate Live definition identity [${collision}].`);
    this.byId.set(definition.id.toLowerCase(), definition);
    this.byId.set(definition.key.toLowerCase(), definition);
    this.byName.set(definition.name.toLowerCase(), definition);
    this.byName.set(kebab(definition.name), definition);
    return definition;
  }

  has(identity) {
    const key = String(identity || '').toLowerCase();
    return this.byId.has(key) || this.byName.has(key);
  }

  get(identity) {
    const key = String(identity || '').toLowerCase();
    const value = this.byId.get(key) || this.byName.get(key);
    if (!value) throw new LiveStudioNotFoundError('Live definition', identity);
    return value;
  }

  list({ type = null, tag = null } = {}) {
    const unique = new Map();
    for (const definition of this.byId.values()) unique.set(definition.id, definition);
    return [...unique.values()]
      .filter((definition) => !type || definition.type === type)
      .filter((definition) => !tag || definition.tags.includes(tag))
      .sort((a, b) => a.id.localeCompare(b.id));
  }

  async discover({ refresh = false } = {}) {
    if (this.loaded && !refresh) return this.list();
    if (refresh) { this.byId.clear(); this.byName.clear(); }
    for (const relative of this.paths) {
      const directory = path.resolve(this.root, relative);
      const files = await listFiles(directory, { extensions: ['.js', '.mjs'], ignored: ['index.js', 'index.mjs'] });
      for (const file of files) {
        try {
          const module = await importFresh(file);
          const Exported = module.default || module.LiveComponent || Object.values(module).find((value) => typeof value === 'function');
          if (typeof Exported !== 'function') continue;
          this.register(classMetadata(Exported, file), { replace: false });
        } catch (error) {
          if (this.strict) throw new LiveStudioValidationError(`Unable to load Live definition [${file}]: ${error.message}`, { file });
        }
      }
    }
    this.loaded = true;
    return this.list();
  }
}

export default LiveDefinitionRegistry;
