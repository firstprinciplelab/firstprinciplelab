'use strict';

import { deepFreeze, frontendError, normalizeIdentifier } from '../support/index.js';

const BUILTINS = Object.freeze({
  blank: Object.freeze({ mode: 'spa', layout: 'blank', features: [], components: [], description: 'Minimal application shell.' }),
  dashboard: Object.freeze({ mode: 'spa', layout: 'dashboard', features: ['navigation', 'dashboard'], components: ['Sidebar', 'Topbar', 'StatCard'], description: 'Authenticated dashboard application.' }),
  authentication: Object.freeze({ mode: 'spa', layout: 'authentication', features: ['auth'], components: ['LoginForm', 'PasswordField'], description: 'Authentication and account entry flows.' }),
  documentation: Object.freeze({ mode: 'sdspa', layout: 'documentation', features: ['docs', 'search'], components: ['DocsSidebar', 'TableOfContents'], description: 'Server-driven documentation application.' }),
  marketing: Object.freeze({ mode: 'islands', layout: 'marketing', features: ['marketing'], components: ['Hero', 'FeatureGrid', 'CallToAction'], description: 'Server-rendered marketing site with hydrated islands.' }),
  commerce: Object.freeze({ mode: 'hybrid', layout: 'commerce', features: ['catalog', 'cart'], components: ['ProductCard', 'CartSummary'], description: 'Commerce shell with explicit realtime ownership.' }),
  editor: Object.freeze({ mode: 'hybrid', layout: 'editor', features: ['editor'], components: ['EditorShell', 'PresencePanel'], description: 'RawNode Editor integration shell.' }),
  operations: Object.freeze({ mode: 'spa', layout: 'operations', features: ['operations'], components: ['HealthCard', 'MetricsPanel'], description: 'Operational control-plane frontend.' }),
  admin: Object.freeze({ mode: 'spa', layout: 'admin', features: ['admin', 'auth'], components: ['AdminSidebar', 'ResourceTable'], description: 'Administration application.' }),
});

export class FrontendPresetRegistry {
  constructor(options = {}) {
    this.presets = new Map();
    this.frozen = false;
    for (const [name, definition] of Object.entries(BUILTINS)) this.register(name, definition, { replace: true });
    for (const [name, definition] of Object.entries(options.presets || {})) this.register(name, definition, { replace: true });
  }
  register(name, definition = {}, options = {}) {
    if (this.frozen) throw frontendError('Frontend preset registry is frozen.', 'FRONTEND_PRESET_REGISTRY_FROZEN');
    const id = normalizeIdentifier(name || definition.name);
    if (this.presets.has(id) && options.replace !== true) throw frontendError(`Frontend preset already registered: ${id}`, 'FRONTEND_PRESET_DUPLICATE');
    const record = deepFreeze({ id, name: definition.name || id, description: definition.description || '', mode: definition.mode || 'spa', layout: definition.layout || 'blank', features: [...(definition.features || [])], components: [...(definition.components || [])], options: { ...(definition.options || {}) } });
    this.presets.set(id, record);
    return record;
  }
  get(name) { return this.presets.get(normalizeIdentifier(name)) || null; }
  require(name) { const preset = this.get(name); if (!preset) throw frontendError(`Unknown frontend preset: ${name}`, 'FRONTEND_PRESET_NOT_FOUND'); return preset; }
  list() { return [...this.presets.values()].sort((a, b) => a.id.localeCompare(b.id)); }
  freeze() { this.frozen = true; return this; }
  toJSON() { return { presets: this.list(), frozen: this.frozen }; }
}
export { BUILTINS as FRONTEND_BUILTIN_PRESETS };
export default FrontendPresetRegistry;
