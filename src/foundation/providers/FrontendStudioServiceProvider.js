'use strict';

import { FrontendStudioManager } from '../../frontend/studio/FrontendStudioManager.js';
import { registerFrontendStudioCommands } from '../../frontend/studio/console/index.js';
import { parseBool } from '../../frontend/studio/support/index.js';

const COMMAND_TAG = 'console.command';
const NAMESPACE_TAG = 'console.namespace';

export class FrontendStudioServiceProvider {
  static priority = 89;
  static dependencies = ['app'];

  constructor(app) { this.app = app; this.manager = null; this.commandRegistration = null; this.booted = false; }

  register() {
    const app = this.app;
    const config = normalizeProviderConfig(app);
    const manager = new FrontendStudioManager({ app, root: app.rootPath || process.cwd(), config });
    this.manager = manager;

    bindInstance(app, 'frontend.studio', manager, 'replace');
    alias(app, 'frontend.studio.manager', 'frontend.studio');
    bindInstance(app, 'frontend.manifest', manager.manifest, 'replace');
    bindInstance(app, 'frontend.generator', manager.generator, 'replace');
    bindInstance(app, 'frontend.definitions', manager.registry, 'replace');
    bindInstance(app, 'frontend.stories', manager.stories, 'replace');
    bindInstance(app, 'frontend.presets', manager.presets, 'replace');
    bindInstance(app, 'reactive.studio', manager, 'replace');

    bindInstance(app, 'console.namespace.frontend', Object.freeze({
      name: 'frontend', label: 'Frontend Studio', description: 'Applications, pages, layouts, components, UI systems, manifests, SSR, hydration, and SDSPA', order: 160, owner: 'rawnode.frontend.studio',
    }), 'replace');
    bindInstance(app, 'console.namespace.reactive', Object.freeze({
      name: 'reactive', label: 'Reactive Runtime', description: 'rawnode-reactive runtime, directives, components, security, metrics, and diagnostics', order: 161, owner: 'rawnode.frontend.studio',
    }), 'replace');
    tag(app, 'console.namespace.frontend', NAMESPACE_TAG);
    tag(app, 'console.namespace.reactive', NAMESPACE_TAG);

    this.commandRegistration = registerFrontendStudioCommands(app, manager, { collisionPolicy: 'preserve' });

    if (typeof app.frontendStudio !== 'function') app.frontendStudio = () => resolve(app, 'frontend.studio');
    if (typeof app.frontendManifest !== 'function') app.frontendManifest = () => resolve(app, 'frontend.manifest');
    if (typeof app.frontendGenerator !== 'function') app.frontendGenerator = () => resolve(app, 'frontend.generator');

    return this;
  }

  async boot() {
    if (this.booted) return this;
    const manager = this.manager || resolve(this.app, 'frontend.studio');
    manager.setView(resolveOptional(this.app, 'view'));
    manager.setEvents(resolveOptional(this.app, 'events'));
    if (manager.config.enabled) {
      const verificationRequired = manager.config.manifest.required && manager.config.manifest.verifyOnBoot;
      const result = await manager.initialize({ verifyManifest: verificationRequired });
      if (verificationRequired && result.ok === false) {
        const error = Object.assign(new Error('Frontend Studio manifest verification failed during boot.'), { code: 'FRONTEND_MANIFEST_BOOT_FAILED', details: result });
        throw error;
      }
    }
    this.booted = true;
    return this;
  }

  async teardown() { await this.manager?.close?.(); this.booted = false; }
  async shutdown() { return this.teardown(); }
  snapshot() { return { booted: this.booted, commands: this.commandRegistration?.commands?.length || 0, manager: this.manager?.snapshot?.() || null }; }
}

function normalizeProviderConfig(app) {
  const source = configValue(app, 'frontend', {}) || {};
  const studio = configValue(app, 'frontendStudio', configValue(app, 'frontend-studio', {})) || {};
  return {
    ...source,
    ...studio,
    enabled: studio.enabled ?? source.enabled ?? parseBool(process.env.FRONTEND_STUDIO_ENABLED, true),
    profile: studio.profile || source.profile || process.env.FRONTEND_PROFILE || 'production',
    mode: studio.mode || source.mode || process.env.FRONTEND_MODE || 'spa',
    basePath: studio.basePath || source.basePath || process.env.FRONTEND_BASE_PATH || '/app',
    strictImports: studio.strictImports ?? source.strictImports ?? process.env.FRONTEND_STRICT_IMPORTS !== 'false',
    paths: { ...(source.paths || {}), ...(studio.paths || {}) },
    limits: { ...(source.limits || {}), ...(studio.limits || {}) },
    security: { ...(source.security || {}), ...(studio.security || {}) },
    manifest: { ...(source.manifest || {}), ...(studio.manifest || {}) },
    hydration: { ...(source.hydration || {}), ...(studio.hydration || {}) },
    localServer: { ...(source.localServer || {}), ...(studio.localServer || {}) },
  };
}
function configValue(app, key, fallback) { try { const config = resolveOptional(app, 'config'); if (typeof config?.get === 'function') return config.get(key, fallback); if (typeof config === 'function') return config(key, fallback); return config?.[key] ?? fallback; } catch { return fallback; } }
function resolve(app, key) { return app?.resolve?.(key) ?? app?.container?.resolve?.(key); }
function resolveOptional(app, key) { try { return resolve(app, key) || null; } catch { return null; } }
function isBound(app, key) { try { return typeof app?.bound === 'function' ? app.bound(key) : !!app?.container?.has?.(key); } catch { return false; } }
function bindInstance(app, key, value, policy = 'preserve') { if (isBound(app, key)) { if (policy === 'preserve') return false; try { app?.container?.forget?.(key); } catch {} } if (typeof app?.instance === 'function') app.instance(key, value); else if (typeof app?.container?.instance === 'function') app.container.instance(key, value); else if (typeof app?.singleton === 'function') app.singleton(key, () => value); else throw new TypeError(`Application cannot bind [${key}].`); return true; }
function alias(app, aliasKey, target) { try { if (typeof app?.alias === 'function') app.alias(aliasKey, target); else if (typeof app?.container?.alias === 'function') app.container.alias(aliasKey, target); else app.singleton?.(aliasKey, () => resolve(app, target)); } catch {} }
function tag(app, key, ...values) { try { if (typeof app?.tag === 'function') return app.tag(key, ...values); if (typeof app?.container?.tag === 'function') return app.container.tag(key, ...values); } catch {} }

export { COMMAND_TAG, NAMESPACE_TAG };
export default FrontendStudioServiceProvider;
