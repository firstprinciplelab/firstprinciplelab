'use strict';
import { deepFreeze } from '../support/index.js';
const PRESETS = Object.freeze({
  blank: Object.freeze({ mode: 'sdspa', morph: true, preserveScroll: true, integrations: [] }),
  documentation: Object.freeze({ mode: 'sdspa', morph: false, preserveScroll: true, format: 'docs', markdown: true, regions: ['DocumentationSidebarRegion'], integrations: ['ReactiveSdspaIntegration'] }),
  dashboard: Object.freeze({ mode: 'sdspa', morph: true, preserveScroll: true, regions: ['ApplicationNavigationRegion', 'NotificationRegion'], integrations: ['LiveSdspaIntegration', 'ReactiveSdspaIntegration'] }),
  authentication: Object.freeze({ mode: 'sdspa', morph: true, preserveScroll: false, integrations: ['ReactiveSdspaIntegration'] }),
  marketing: Object.freeze({ mode: 'sdspa', morph: false, preserveScroll: true, integrations: ['ReactiveSdspaIntegration'] }),
  commerce: Object.freeze({ mode: 'sdspa', morph: true, preserveScroll: true, integrations: ['LiveSdspaIntegration', 'ReactiveSdspaIntegration', 'StorageSdspaIntegration'] }),
  workspace: Object.freeze({ mode: 'sdspa', morph: true, preserveScroll: true, regions: ['WorkspaceSidebarRegion', 'WorkspaceToolbarRegion'], integrations: ['EditorSdspaIntegration', 'LiveSdspaIntegration', 'ReactiveSdspaIntegration'] }),
  editor: Object.freeze({ mode: 'sdspa', morph: true, preserveScroll: true, integrations: ['EditorSdspaIntegration', 'LiveSdspaIntegration'] }),
  operations: Object.freeze({ mode: 'sdspa', morph: true, preserveScroll: true, integrations: ['LiveSdspaIntegration', 'ReactiveSdspaIntegration'] }),
  admin: Object.freeze({ mode: 'sdspa', morph: true, preserveScroll: true, regions: ['ApplicationNavigationRegion'], integrations: ['LiveSdspaIntegration', 'ReactiveSdspaIntegration'] }),
});
export class SdspaPresetRegistry {
  constructor(options = {}) { this.presets = new Map(Object.entries(PRESETS)); for (const [name, value] of Object.entries(options.presets || {})) this.register(name, value); }
  register(name, value, options = {}) { const key = String(name || '').trim().toLowerCase(); if (!key) throw new TypeError('Preset name is required.'); if (this.presets.has(key) && options.replace !== true) throw new Error(`SDSPA preset [${key}] already exists.`); this.presets.set(key, deepFreeze({ ...(value || {}) })); return this; }
  get(name = 'blank') { return this.presets.get(String(name).toLowerCase()) || this.presets.get('blank'); }
  list() { return [...this.presets].map(([name, value]) => deepFreeze({ name, ...value })).sort((a, b) => a.name.localeCompare(b.name)); }
}
export { PRESETS as SDSPA_STUDIO_PRESETS };
export default SdspaPresetRegistry;
