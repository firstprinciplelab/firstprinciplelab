'use strict';

import { createHash } from 'node:crypto';

export function stableStringify(value, spacing = 0) { return JSON.stringify(stable(value), null, spacing); }
export function sha256(value) { return createHash('sha256').update(typeof value === 'string' || Buffer.isBuffer(value) ? value : stableStringify(value)).digest('hex'); }
function stable(value) { if (Array.isArray(value)) return value.map(stable); if (!value || typeof value !== 'object') return value; return Object.fromEntries(Object.keys(value).sort().map((key) => [key, stable(value[key])])); }

export class CssManifestCompiler {
  constructor(options = {}) {
    this.manager = options.manager;
    this.version = options.version || '4.0.0';
    this.maxBytes = Math.max(1024, Number(options.maxBytes || 32 * 1024 * 1024));
  }

  compile(context = {}) {
    const css = this.manager;
    const sheets = css.sheets().map((entry) => ({
      id: entry.id,
      hash: entry.hash,
      bytes: entry.bytes,
      scopeId: entry.scopeId || null,
      critical: entry.critical === true,
      owner: entry.owner || null,
      layer: entry.layer || null,
      media: entry.media || null,
      route: entry.route || null,
      component: entry.component || null,
      tenant: entry.tenant || null,
      theme: entry.theme || null,
      capabilities: [...(entry.capabilities || [])],
      href: entry.href || null,
      integrity: entry.integrity || null,
      priority: Number(entry.priority || 0),
      styleRevision: entry.styleRevision || null,
      dependencies: [...(entry.dependencies || [])],
    })).sort((left, right) => left.id.localeCompare(right.id));

    const payload = {
      schemaVersion: 4,
      cssVersion: this.version,
      environment: css.configuration.get('environment'),
      profile: css.configuration.get('profile'),
      scopeAttribute: css.configuration.get('scopeAttribute'),
      generatedAt: context.generatedAt || new Date().toISOString(),
      sheets,
      tokens: css.tokens.snapshot(),
      themes: css.themes.snapshot(),
      recipes: css.recipes?.snapshot?.() || null,
      atomic: css.atomic?.snapshot?.() || null,
      graph: css.graph?.snapshot?.() || null,
      intelligence: css.intelligence?.snapshot?.() || null,
      patches: {
        protocolVersion: 4,
        application: css.configuration.get('patches.application'),
        namespace: css.configuration.get('patches.namespace'),
        channel: css.configuration.get('patches.channel'),
        signed: Boolean(css.configuration.get('patches.signingKey')),
        requireSignature: css.configuration.get('patches.requireSignature'),
      },
      designSystem: {
        identity: css.designSystem?.document?.().identity || null,
        path: css.configuration.get('designSystem.path'),
        designOps: css.designOps?.snapshot?.() || null,
      },
      federation: css.federation?.snapshot?.() || null,
      delivery: css.delivery?.snapshot?.() || null,
      continuity: css.continuity?.snapshot?.() || null,
      adaptive: css.adaptive?.snapshot?.() || null,
      quality: {
        contracts: css.visualContractRegistry?.snapshot?.() || null,
        maximumMatrixCases: css.configuration.get('limits.maxVisualMatrixCases'),
      },
      optimization: css.continuousOptimizer?.snapshot?.() || null,
      build: {
        enabled: css.configuration.get('build.enabled'),
        outDir: css.configuration.get('build.outDir'),
        minify: css.configuration.get('build.minify'),
        pruneUnused: css.configuration.get('build.pruneUnused'),
        useCoverage: css.configuration.get('build.useCoverage'),
        prewarmPaths: css.configuration.get('build.prewarmPaths'),
        prewarmConcurrency: css.configuration.get('build.prewarmConcurrency'),
        prewarmMaxFiles: css.configuration.get('build.prewarmMaxFiles'),
      },
      view: {
        nativeScopedStyles: css.configuration.get('view.nativeScopedStyles'),
        directive: css.configuration.get('view.directive'),
        globalDirective: css.configuration.get('view.globalDirective'),
      },
      transitions: css.configuration.get('transitions'),
    };

    const identity = { ...payload };
    delete identity.generatedAt;
    const buildId = sha256(identity);
    const manifest = Object.freeze({ ...payload, buildId });
    const bytes = Buffer.byteLength(stableStringify(manifest));
    if (bytes > this.maxBytes) {
      throw Object.assign(new RangeError(`CSS manifest exceeds ${this.maxBytes} bytes.`), {
        code: 'CSS_MANIFEST_BYTES',
        details: { bytes, maxBytes: this.maxBytes },
      });
    }
    return Object.freeze({ ...manifest, bytes });
  }
}

export default CssManifestCompiler;
