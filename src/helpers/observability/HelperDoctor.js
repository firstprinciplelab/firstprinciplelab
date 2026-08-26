'use strict';
export class HelperDoctor {
  constructor(runtime) { this.runtime = runtime; }
  inspect(options = {}) {
    const issues = []; const registry = this.runtime.registry;
    if (!registry.compiled) issues.push({ code: 'HELPER_REGISTRY_NOT_COMPILED', level: this.runtime.profile.name === 'compat' ? 'warning' : 'error' });
    for (const collision of registry.collisions) issues.push({ code: 'HELPER_COLLISION_RECORDED', level: 'warning', ...collision });
    for (const definition of registry.list()) {
      for (const dependency of definition.dependencies) if (!registry.has(dependency)) issues.push({ code: 'HELPER_DEPENDENCY_MISSING', level: 'error', helper: definition.name, dependency });
      for (const capability of definition.capabilities) if (!this.runtime.contextAdapter.hasCapability(capability)) issues.push({ code: 'HELPER_CAPABILITY_UNAVAILABLE', level: options.requireCapabilities || this.runtime.profile.validateCapabilities ? 'error' : 'warning', helper: definition.name, capability });
      if (definition.async && definition.kind === 'pure' && definition.hotPath) issues.push({ code: 'HELPER_ASYNC_HOT_PATH', level: 'warning', helper: definition.name });
      if (definition.sensitive && (definition.targets.includes('view') || definition.targets.includes('browser'))) issues.push({ code: 'HELPER_SENSITIVE_EXPOSURE_DECLARED', level: 'error', helper: definition.name });
    }
    const errors = issues.filter((issue) => issue.level === 'error').length; const warnings = issues.filter((issue) => issue.level === 'warning').length;
    return Object.freeze({ ok: errors === 0, checkedAt: new Date().toISOString(), state: this.runtime.state, profile: this.runtime.profile.name, summary: { helpers: registry.definitions.size, aliases: registry.aliases.size, owners: registry.owners.size, errors, warnings }, issues: Object.freeze(issues), health: this.runtime.health() });
  }
}
export default HelperDoctor;
