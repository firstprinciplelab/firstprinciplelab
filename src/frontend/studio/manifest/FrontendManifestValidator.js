'use strict';

import { deepFreeze } from '../support/index.js';

export class FrontendManifestValidator {
  constructor(options = {}) {
    this.limits = Object.freeze({
      files: Number(options.maxFiles) || 20_000,
      routes: Number(options.maxRoutes) || 4096,
      components: Number(options.maxComponents) || 4096,
      manifestBytes: Number(options.maxManifestBytes) || 4 * 1024 * 1024,
    });
  }

  validate(manifest, options = {}) {
    const issues = [];
    if (!manifest || typeof manifest !== 'object') issues.push(issue('error', 'manifest-invalid', 'Frontend manifest must be an object.'));
    const files = manifest?.files || [];
    const routes = manifest?.routes || [];
    const components = manifest?.components || [];
    if (files.length > this.limits.files) issues.push(issue('error', 'file-limit', `Frontend file count exceeds ${this.limits.files}.`));
    if (routes.length > this.limits.routes) issues.push(issue('error', 'route-limit', `Frontend route count exceeds ${this.limits.routes}.`));
    if (components.length > this.limits.components) issues.push(issue('error', 'component-limit', `Frontend component count exceeds ${this.limits.components}.`));
    duplicates(routes.map((item) => item.name).filter(Boolean), 'route-name-duplicate', issues);
    duplicates(components.map((item) => item.key).filter(Boolean), 'component-key-duplicate', issues);
    duplicates((manifest?.webComponents || []).map((item) => item.tag).filter(Boolean), 'custom-element-duplicate', issues);
    for (const component of components) if (component.key && !/^[a-z][a-z0-9._-]*$/i.test(component.key)) issues.push(issue('error', 'component-key-invalid', `Invalid component key: ${component.key}`, component.file));
    for (const component of manifest?.webComponents || []) if (component.tag && !/^[a-z][a-z0-9]*(?:-[a-z0-9]+)+$/.test(component.tag)) issues.push(issue('error', 'custom-element-tag-invalid', `Invalid custom element tag: ${component.tag}`, component.file));
    for (const route of routes) if (route.path && !String(route.path).startsWith('/')) issues.push(issue('error', 'route-path-invalid', `Route path must begin with /: ${route.path}`, route.file));
    for (const unresolved of manifest?.assetGraph?.unresolved || []) issues.push(issue(options.strictImports === false ? 'warning' : 'error', 'import-unresolved', `Unresolved import ${unresolved.specifier}`, unresolved.from));
    for (const cycle of manifest?.assetGraph?.cycles || []) issues.push(issue('warning', 'import-cycle', `Import cycle: ${cycle.join(' -> ')}`));
    for (const hydrationIssue of manifest?.hydration?.issues || []) issues.push(hydrationIssue);
    for (const mapIssue of manifest?.importmap?.issues || []) issues.push(mapIssue);
    for (const securityIssue of manifest?.security?.findings || []) issues.push(securityIssue);
    if (manifest?.serializedBytes > this.limits.manifestBytes) issues.push(issue('error', 'manifest-size', `Manifest exceeds ${this.limits.manifestBytes} bytes.`));
    return deepFreeze({ ok: !issues.some((item) => item.level === 'error'), issues, summary: { errors: issues.filter((item) => item.level === 'error').length, warnings: issues.filter((item) => item.level === 'warning').length } });
  }
}
function duplicates(values, code, issues) { const seen = new Set(); for (const value of values) { if (seen.has(value)) issues.push(issue('error', code, `Duplicate value: ${value}`)); seen.add(value); } }
function issue(level, code, message, file = null) { return Object.freeze({ level, code, message, file }); }
export default FrontendManifestValidator;
