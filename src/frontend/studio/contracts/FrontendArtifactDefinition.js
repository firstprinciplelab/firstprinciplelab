'use strict';

import { deepFreeze, frontendError, normalizeIdentifier } from '../support/index.js';

export const FRONTEND_ARTIFACT_KINDS = Object.freeze([
  'application', 'feature', 'controller', 'model', 'store', 'router', 'route',
  'page', 'layout', 'view', 'component', 'island', 'web-component', 'resource',
  'repository', 'service', 'policy', 'middleware', 'form', 'transport', 'plugin',
  'test', 'ui-library', 'ui-component', 'theme', 'token', 'pattern', 'icon', 'story', 'preset',
]);

export class FrontendArtifactDefinition {
  constructor(input = {}) {
    const kind = normalizeIdentifier(input.kind || 'component');
    if (!FRONTEND_ARTIFACT_KINDS.includes(kind)) throw frontendError(`Unsupported frontend artifact kind: ${kind}`, 'FRONTEND_ARTIFACT_KIND_INVALID');
    this.kind = kind;
    this.name = String(input.name || '').trim();
    if (!this.name) throw frontendError('Frontend artifact name is required.', 'FRONTEND_ARTIFACT_NAME_REQUIRED');
    this.id = normalizeIdentifier(input.id || this.name);
    this.version = String(input.version || '1.0.0');
    this.path = input.path ? String(input.path) : null;
    this.capabilities = Object.freeze([...(input.capabilities || [])].map(String));
    this.variables = deepFreeze({ ...(input.variables || {}) });
    this.metadata = deepFreeze({ ...(input.metadata || {}) });
    Object.freeze(this);
  }
  toJSON() { return { kind: this.kind, name: this.name, id: this.id, version: this.version, path: this.path, capabilities: [...this.capabilities], variables: this.variables, metadata: this.metadata }; }
}
export default FrontendArtifactDefinition;
