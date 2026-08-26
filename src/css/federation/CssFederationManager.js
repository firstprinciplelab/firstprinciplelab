'use strict';
import { CssFederationRegistry } from './CssFederationRegistry.js';
import { CssNamespaceAllocator } from './CssNamespaceAllocator.js';
import { CssSharedTokenContract } from './CssSharedTokenContract.js';
import { CssCapabilityNegotiator } from './CssCapabilityNegotiator.js';
import { CssVersionNegotiator } from './CssVersionNegotiator.js';
import { CssChunkResolver } from './CssChunkResolver.js';
import { CssFederationDoctor } from './CssFederationDoctor.js';
import { deepFreeze } from '../intelligence/support.js';
export class CssFederationManager {
  constructor(options = {}) { this.registry = options.registry || new CssFederationRegistry(options); this.namespaces = options.namespaces || new CssNamespaceAllocator(options); this.tokens = options.tokens || new CssSharedTokenContract(); this.capabilities = options.capabilities || new CssCapabilityNegotiator(); this.versions = options.versions || new CssVersionNegotiator(); this.chunks = options.chunks || new CssChunkResolver(); this.doctor = options.doctor || new CssFederationDoctor(); }
  register(manifest, options = {}) { const value = this.registry.register(manifest, options); try { for (const contract of value.contracts) this.namespaces.allocate(contract.namespace, value.application, { metadata: { contract: contract.id } }); } catch (error) { this.registry.remove(value.application); throw error; } return value; }
  negotiate(host, application, context = {}) { const local = typeof host === 'string' ? this.registry.get(host) : host; const remote = typeof application === 'string' ? this.registry.get(application) : application; if (!local || !remote) throw Object.assign(new Error('CSS federation manifest is missing.'), { code: 'CSS_FEDERATION_MANIFEST_MISSING' }); const version = this.versions.negotiate(context.requiredVersion || local.version, remote.version, context.versionOptions); const capabilities = this.capabilities.negotiate(context.requiredCapabilities || local.capabilities, remote.capabilities, { optional: context.optionalCapabilities }); const tokenReports = []; for (const contract of remote.contracts) tokenReports.push({ contract: contract.id, report: this.tokens.compare(contract.requiredTokens, { ...local.sharedTokens, ...context.tokens }) }); const ok = version.compatible && capabilities.ok && tokenReports.every((entry) => entry.report.ok); const chunks = ok ? this.chunks.resolve([remote], context) : { chunks: [], fetch: [], cached: [], bytes: 0 }; return deepFreeze({ ok, host: local.application, application: remote.application, version, capabilities, tokens: tokenReports, chunks }); }
  inspect(options = {}) { return this.doctor.inspect(this.registry, options); }
  snapshot() { return deepFreeze({ registry: this.registry.snapshot(), namespaces: this.namespaces.snapshot(), doctor: this.inspect() }); }
}
export default CssFederationManager;
