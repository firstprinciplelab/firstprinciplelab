'use strict';

import { resolveCssCompatibilityProfile } from '../compatibility/CompatibilityProfile.js';

const TOP_LEVEL = new Set(['enabled','profile','rootSelector','scopeAttribute','layer','tokens','themes','compiler','runtime','ssr','observability','studio','security','limits']);
function object(value) { return value && typeof value === 'object' && !Array.isArray(value) ? value : {}; }
function bool(value, fallback) {
  if (value === true || value === false) return value;
  if (value == null || value === '') return fallback;
  const normalized = String(value).trim().toLowerCase();
  if (['1','true','yes','on','enabled'].includes(normalized)) return true;
  if (['0','false','no','off','disabled'].includes(normalized)) return false;
  return fallback;
}
function integer(value, fallback, min = 0, max = Number.MAX_SAFE_INTEGER) {
  const number = Number(value); return Number.isSafeInteger(number) && number >= min && number <= max ? number : fallback;
}
function deepFreeze(value, seen = new WeakSet()) {
  if (!value || typeof value !== 'object' || seen.has(value)) return value;
  seen.add(value); for (const child of Object.values(value)) deepFreeze(child, seen); return Object.freeze(value);
}

export class CssConfiguration {
  constructor(input = {}, options = {}) {
    const source = object(input);
    const environment = String(options.environment || process.env.APP_ENV || process.env.NODE_ENV || 'development').toLowerCase();
    const requested = source.profile || options.profile || process.env.CSS_PROFILE || (environment === 'production' ? 'production' : 'enterprise');
    this.profile = resolveCssCompatibilityProfile(requested, source.compatibilityOverrides || {});
    if (this.profile.strictConfiguration) {
      const unknown = Object.keys(source).filter((key) => !TOP_LEVEL.has(key) && key !== 'compatibilityOverrides');
      if (unknown.length) throw Object.assign(new Error(`Unknown RawNode CSS configuration keys: ${unknown.join(', ')}`), { code: 'CSS_CONFIGURATION_UNKNOWN_KEY', details: { unknown } });
    }
    const limits = { ...this.profile.limits, ...object(source.limits) };
    this.value = deepFreeze({
      enabled: bool(source.enabled, true),
      profile: this.profile.name,
      environment,
      rootSelector: String(source.rootSelector || ':root'),
      scopeAttribute: String(source.scopeAttribute || 'data-rn-css-scope'),
      layer: String(source.layer || 'rawnode'),
      tokens: { prefix: String(source.tokens?.prefix || 'rn'), ...object(source.tokens) },
      themes: { attribute: String(source.themes?.attribute || 'data-rn-theme'), default: source.themes?.default || 'default', ...object(source.themes) },
      compiler: { scope: source.compiler?.scope !== false, minify: bool(source.compiler?.minify, environment === 'production'), ...object(source.compiler) },
      runtime: { structuralReactivity: bool(source.runtime?.structuralReactivity, this.profile.allowStructuralReactivity), ...object(source.runtime) },
      ssr: { collect: source.ssr?.collect !== false, inlineCritical: bool(source.ssr?.inlineCritical, true), ...object(source.ssr) },
      observability: { enabled: bool(source.observability?.enabled, this.profile.metrics), prefix: String(source.observability?.prefix || 'rawnode_css'), historyLimit: integer(source.observability?.historyLimit, 256, 0, 100_000), ...object(source.observability) },
      studio: { enabled: bool(source.studio?.enabled, this.profile.studio), ...object(source.studio) },
      security: {
        rejectUnsafeSelectors: bool(source.security?.rejectUnsafeSelectors, this.profile.rejectUnsafeSelectors),
        rejectDangerousUrls: bool(source.security?.rejectDangerousUrls, this.profile.rejectDangerousUrls),
        allowGlobalEscape: bool(source.security?.allowGlobalEscape, this.profile.allowGlobalEscape),
        ...object(source.security),
      },
      limits: {
        maxSourceBytes: integer(limits.maxSourceBytes, this.profile.limits.maxSourceBytes, 1),
        maxSheets: integer(limits.maxSheets, this.profile.limits.maxSheets, 1),
        maxRulesPerSheet: integer(limits.maxRulesPerSheet, this.profile.limits.maxRulesPerSheet, 1),
        maxTokens: integer(limits.maxTokens, this.profile.limits.maxTokens, 1),
        maxThemes: integer(limits.maxThemes, this.profile.limits.maxThemes, 1),
        maxSelectorBytes: integer(limits.maxSelectorBytes, this.profile.limits.maxSelectorBytes, 1),
        maxVariableBytes: integer(limits.maxVariableBytes, this.profile.limits.maxVariableBytes, 1),
      },
    });
  }
  get(path, fallback = undefined) {
    if (!path) return this.value;
    let current = this.value; for (const part of String(path).split('.')) current = current?.[part];
    return current === undefined ? fallback : current;
  }
  toJSON() { return structuredClone(this.value); }
}

export default CssConfiguration;
