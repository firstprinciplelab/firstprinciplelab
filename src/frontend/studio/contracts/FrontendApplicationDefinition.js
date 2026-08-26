'use strict';

import { csv, deepFreeze, frontendError, normalizeIdentifier } from '../support/index.js';

export const FRONTEND_MODES = Object.freeze(['enhanced', 'islands', 'spa', 'sdspa', 'ssr', 'hybrid']);
export const FRONTEND_STATE_OWNERS = Object.freeze(['browser', 'server', 'shared-protocol']);

export class FrontendApplicationDefinition {
  constructor(input = {}) {
    const source = typeof input === 'function' ? input() : input;
    if (!source || typeof source !== 'object') throw frontendError('Frontend application definition must be an object.', 'FRONTEND_DEFINITION_INVALID');
    const id = normalizeIdentifier(source.id || source.name || 'main');
    const mode = String(source.mode || 'spa').toLowerCase();
    if (!FRONTEND_MODES.includes(mode)) throw frontendError(`Unsupported frontend mode: ${mode}`, 'FRONTEND_MODE_INVALID', { mode, allowed: FRONTEND_MODES });
    const stateOwner = String(source.stateOwner || (mode === 'hybrid' ? 'shared-protocol' : 'browser')).toLowerCase();
    if (!FRONTEND_STATE_OWNERS.includes(stateOwner)) throw frontendError(`Unsupported state owner: ${stateOwner}`, 'FRONTEND_STATE_OWNER_INVALID');

    this.id = id;
    this.name = String(source.name || id);
    this.version = String(source.version || '1.0.0');
    this.mode = mode;
    this.preset = normalizeIdentifier(source.preset || 'blank');
    this.basePath = normalizeBasePath(source.basePath || '/app');
    this.entry = String(source.entry || `/assets/js/app/applications/${id}.js`);
    this.outlet = String(source.outlet || '#app');
    this.layout = source.layout ? String(source.layout) : null;
    this.stateOwner = stateOwner;
    this.routes = Object.freeze(csv(source.routes));
    this.components = Object.freeze(csv(source.components));
    this.features = Object.freeze(csv(source.features));
    this.plugins = Object.freeze(csv(source.plugins));
    this.realtime = deepFreeze({
      mode: source.realtime?.mode || source.realtime || 'none',
      namespace: source.realtime?.namespace || null,
      serverAuthoritative: stateOwner === 'server',
    });
    this.hydration = deepFreeze({
      strategy: source.hydration?.strategy || hydrationDefault(mode),
      replayEvents: source.hydration?.replayEvents !== false,
      timeoutMs: bounded(source.hydration?.timeoutMs, 15_000, 0, 120_000),
    });
    this.security = deepFreeze({
      strictImports: source.security?.strictImports !== false,
      sameOrigin: source.security?.sameOrigin !== false,
      allowUnsafeHtml: source.security?.allowUnsafeHtml === true,
      allowedExternalOrigins: Object.freeze(csv(source.security?.allowedExternalOrigins)),
    });
    this.metadata = deepFreeze({ ...(source.metadata || {}) });
    Object.freeze(this);
  }

  toJSON() {
    return {
      id: this.id, name: this.name, version: this.version, mode: this.mode,
      preset: this.preset, basePath: this.basePath, entry: this.entry,
      outlet: this.outlet, layout: this.layout, stateOwner: this.stateOwner,
      routes: [...this.routes], components: [...this.components], features: [...this.features],
      plugins: [...this.plugins], realtime: this.realtime, hydration: this.hydration,
      security: this.security, metadata: this.metadata,
    };
  }
}

function normalizeBasePath(value) {
  let selected = String(value || '/').trim();
  if (!selected.startsWith('/')) selected = `/${selected}`;
  selected = selected.replace(/\/+/g, '/').replace(/\/$/, '');
  return selected || '/';
}
function hydrationDefault(mode) {
  if (mode === 'islands') return 'visible';
  if (mode === 'enhanced' || mode === 'sdspa') return 'manual';
  return 'immediate';
}
function bounded(value, fallback, minimum, maximum) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.min(maximum, Math.max(minimum, Math.trunc(number))) : fallback;
}
export default FrontendApplicationDefinition;
