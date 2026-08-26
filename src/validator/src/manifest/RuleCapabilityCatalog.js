'use strict';

const PORTABLE_RULES = new Set([
  'required','present','filled','prohibited','minLength','maxLength','length','min','max','between','finite','multipleOf','regex','in','notIn','accepted','declined','isEmail','isURL','isUUID','isULID','isIP','startsWith','endsWith','contains','alpha','alphaNumeric','same','different','requiredIf','requiredUnless','requiredWith','requiredWithout','trim','lower','upper',
]);
const DATABASE_RULES = new Set(['unique', 'exists']);
const NETWORK_RULES = new Set(['emailDomain', 'dns', 'mx', 'smtp', 'reachable', 'urlReachable']);

function classifyRule(operation = {}) {
  const definition = operation.definition || {};
  if (Array.isArray(definition.capabilities) && definition.capabilities.length) {
    return {
      capabilities: [...definition.capabilities],
      targets: definition.targets?.length ? [...definition.targets] : inferTargets(definition.capabilities),
      privacy: definition.privacy || (definition.sensitive ? 'sensitive' : 'public'),
      authoritative: definition.capabilities.includes('server-authoritative'),
    };
  }
  const name = String(operation.name || definition.name || '');
  if (DATABASE_RULES.has(name)) return { capabilities: ['database', 'server-authoritative'], targets: ['node', 'server'], privacy: 'private', authoritative: true };
  if (NETWORK_RULES.has(name)) return { capabilities: ['network', 'server-authoritative'], targets: ['node', 'server'], privacy: 'private', authoritative: true };
  if (name === 'custom' || name === 'compliance' || operation.args?.some((value) => typeof value === 'function')) return { capabilities: ['server-authoritative'], targets: ['node', 'server'], privacy: definition.sensitive ? 'sensitive' : 'private', authoritative: true };
  if (PORTABLE_RULES.has(name) && definition.workerSafe !== false) return { capabilities: ['portable'], targets: ['universal', 'node', 'browser', 'worker'], privacy: definition.sensitive ? 'sensitive' : 'public', authoritative: false };
  return { capabilities: definition.workerSafe ? ['portable'] : ['server-authoritative'], targets: definition.workerSafe ? ['universal', 'node', 'browser', 'worker'] : ['node', 'server'], privacy: definition.sensitive ? 'sensitive' : 'private', authoritative: definition.workerSafe !== true };
}
function inferTargets(capabilities) { return capabilities.includes('portable') ? ['universal', 'node', 'browser', 'worker'] : ['node', 'server']; }
module.exports = { classifyRule, PORTABLE_RULES, DATABASE_RULES, NETWORK_RULES };
