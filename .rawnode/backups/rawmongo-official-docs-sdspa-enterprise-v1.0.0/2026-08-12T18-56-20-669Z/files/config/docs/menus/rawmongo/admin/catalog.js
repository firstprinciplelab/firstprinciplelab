
'use strict';
// config/docs/menus/rawmongo/admin/catalog.js

import { deepFreeze } from '../../menu-utils.js';

/**
 * Canonical RawMongo Admin documentation-page catalogue.
 *
 * Keep page identity here—not in the sidebar tree—so the same metadata can
 * power navigation, controllers, routes, search, sitemaps, landing cards,
 * previous/next links, and content conformance checks.
 */
export const RAWMONGO_ADMIN_PAGES = deepFreeze([
  {
    id: 'rawmongo-admin-overview',
    slug: 'index',
    path: '',
    method: 'index',
    routeName: 'index',
    label: 'Admin Overview',
    group: 'start',
    icon: 'tabler-user-shield',
    badge: 'Start',
    badgeTone: 'success',
    description: 'The purpose, scope, construction paths, and operational boundaries of RawMongo Admin.',
    keywords: ['admin', 'overview', 'introduction', 'database administration'],
    aliases: ['home', 'overview'],
  },
  {
    id: 'rawmongo-admin-landing',
    slug: 'landing',
    path: 'landing',
    method: 'landing',
    routeName: 'landing',
    label: 'Admin Landing',
    group: 'start',
    icon: 'tabler-layout-dashboard',
    description: 'A product-style landing page for the RawMongo Admin primitive.',
    keywords: ['landing', 'admin', 'module', 'overview'],
    optional: true,
  },
  {
    id: 'rawmongo-admin-main-features',
    slug: 'main-features',
    path: 'main-features',
    method: 'mainFeatures',
    routeName: 'mainFeatures',
    label: 'Main Features',
    group: 'start',
    icon: 'tabler-sparkles',
    badge: 'Tour',
    badgeTone: 'info',
    description: 'A concise capability map covering commands, diagnostics, validation, integration, and operations.',
    keywords: ['features', 'capabilities', 'tour', 'admin commands'],
    aliases: ['features', 'main features'],
  },
  {
    id: 'rawmongo-admin-core-philosophy',
    slug: 'core-philosophy',
    path: 'core-philosophy',
    method: 'corePhilosophy',
    routeName: 'corePhilosophy',
    label: 'Core Philosophy',
    group: 'foundations',
    icon: 'tabler-compass',
    badge: 'Core',
    badgeTone: 'primary',
    description: 'The design philosophy, source-of-truth rules, and scope-first reasoning behind Admin.',
    keywords: ['philosophy', 'design', 'scope', 'source of truth'],
    aliases: ['philosophy', 'core philosophy'],
  },
  {
    id: 'rawmongo-admin-mental-model',
    slug: 'mental-model',
    path: 'mental-model',
    method: 'mentalModel',
    routeName: 'mentalModel',
    label: 'Mental Model',
    group: 'foundations',
    icon: 'tabler-brain',
    description: 'How Admin relates to Db, MongoClient, sessions, commands, and database targeting.',
    keywords: ['mental model', 'architecture', 'db', 'mongoclient', 'session'],
    aliases: ['mental model'],
  },
  {
    id: 'rawmongo-admin-exhaustive-api',
    slug: 'exhaustive-api',
    path: 'exhaustive-api',
    method: 'exhaustiveApi',
    routeName: 'exhaustiveApi',
    label: 'Exhaustive API',
    group: 'api-usage',
    icon: 'tabler-list-details',
    badge: 'API',
    badgeTone: 'success',
    description: 'The complete public class, method, argument, routing, and return-value contract.',
    keywords: ['api', 'reference', 'methods', 'arguments', 'returns'],
    aliases: ['exhausive-api', 'exhausive api', 'api'],
  },
  {
    id: 'rawmongo-admin-configuration',
    slug: 'configuration',
    path: 'configuration',
    method: 'configuration',
    routeName: 'configuration',
    label: 'Configuration',
    group: 'api-usage',
    icon: 'tabler-adjustments-horizontal',
    description: 'Option forwarding, defaults, command shapes, sessions, and surrounding client configuration.',
    keywords: ['configuration', 'options', 'defaults', 'sessions', 'command shape'],
  },
  {
    id: 'rawmongo-admin-command',
    slug: 'command',
    path: 'command',
    method: 'command',
    routeName: 'command',
    label: 'Command Path Trace Matrix',
    group: 'api-usage',
    icon: 'tabler-route-alt-left',
    badge: 'Trace',
    badgeTone: 'warning',
    description: 'Exact call paths, target databases, injected fields, sessions, transactions, and lifecycle behavior.',
    keywords: ['command', 'trace', 'executeCommand', '$db', 'session', 'transaction'],
    aliases: ['commmand', 'commands', 'command path'],
  },
  {
    id: 'rawmongo-admin-recipes',
    slug: 'recipes',
    path: 'recipes',
    method: 'recipes',
    routeName: 'recipes',
    label: 'Recipes',
    group: 'api-usage',
    icon: 'tabler-flask',
    description: 'Production-oriented examples for health checks, diagnostics, inventory, validation, and wrappers.',
    keywords: ['recipes', 'examples', 'patterns', 'health checks', 'diagnostics'],
  },
  {
    id: 'rawmongo-admin-reference',
    slug: 'reference',
    path: 'reference',
    method: 'reference',
    routeName: 'reference',
    label: 'Reference Appendix',
    group: 'api-usage',
    icon: 'tabler-book-2',
    description: 'A compact method map, compatibility notes, error strings, and routing rules.',
    keywords: ['reference', 'appendix', 'compatibility', 'method map', 'errors'],
  },
  {
    id: 'rawmongo-admin-integration',
    slug: 'integration',
    path: 'integration',
    method: 'integration',
    routeName: 'integration',
    label: 'Integration Points',
    group: 'integration',
    icon: 'tabler-plug-connected',
    description: 'Boundaries between Admin, Db, Collection, MongoClient, sessions, and change streams.',
    keywords: ['integration', 'db', 'collection', 'mongoclient', 'change stream'],
  },
  {
    id: 'rawmongo-admin-service-provider',
    slug: 'service-provider',
    path: 'service-provider',
    method: 'serviceProvider',
    routeName: 'serviceProvider',
    label: 'Service Provider',
    group: 'integration',
    icon: 'tabler-box-seam',
    badge: 'Framework',
    badgeTone: 'info',
    description: 'Container bindings, manager-created Admin instances, lifecycle, caching, and framework wiring.',
    keywords: ['service provider', 'container', 'manager', 'binding', 'application'],
    aliases: ['server-provider', 'provider'],
  },
  {
    id: 'rawmongo-admin-security',
    slug: 'security',
    path: 'security',
    method: 'security',
    routeName: 'security',
    label: 'Security Boundaries',
    group: 'security-operations',
    icon: 'tabler-shield-lock',
    badge: 'Critical',
    badgeTone: 'danger',
    description: 'Authentication boundaries, authorization, redaction, command exposure, and verification strategy.',
    keywords: ['security', 'authorization', 'authentication', 'redaction', 'raw commands'],
  },
  {
    id: 'rawmongo-admin-performance',
    slug: 'performance',
    path: 'performance',
    method: 'performance',
    routeName: 'performance',
    label: 'Performance & Safety',
    group: 'security-operations',
    icon: 'tabler-gauge',
    description: 'Latency sources, pooling, transport, response size, debugging, and operational safety.',
    keywords: ['performance', 'latency', 'pool', 'debugging', 'safety'],
  },
  {
    id: 'rawmongo-admin-observability',
    slug: 'observability',
    path: 'observability',
    method: 'observability',
    routeName: 'observability',
    label: 'Observability',
    group: 'security-operations',
    icon: 'tabler-activity-heartbeat',
    badge: 'Ops',
    badgeTone: 'success',
    description: 'Metrics, health, diagnostics, logging, command spans, and monitoring patterns.',
    keywords: ['observability', 'metrics', 'health', 'logging', 'diagnostics', 'tracing'],
  },
  {
    id: 'rawmongo-admin-production-runbooks',
    slug: 'production-runbooks',
    path: 'production-runbooks',
    method: 'productionRunbooks',
    routeName: 'productionRunbooks',
    label: 'Production Runbooks',
    group: 'security-operations',
    icon: 'tabler-book-2',
    badge: 'Runbook',
    badgeTone: 'warning',
    description: 'Incident response for failed, slow, unauthorized, misrouted, or topology-sensitive operations.',
    keywords: ['production', 'runbook', 'incident', 'operations', 'troubleshooting'],
    aliases: ['production runbooks'],
  },
  {
    id: 'rawmongo-admin-enterprise-adoption',
    slug: 'enterprise-adoption',
    path: 'enterprise-adoption',
    method: 'enterpriseAdoption',
    routeName: 'enterpriseAdoption',
    label: 'Enterprise Adoption',
    group: 'adoption-change',
    icon: 'tabler-building-community',
    badge: 'Enterprise',
    badgeTone: 'danger',
    description: 'Team conventions, scope selection, wrappers, governance, rollout, and adoption decisions.',
    keywords: ['enterprise', 'adoption', 'governance', 'team conventions', 'standards'],
    aliases: ['enterprize-adoption', 'enterprize adoption', 'enterprise adoption'],
  },
  {
    id: 'rawmongo-admin-migration-playbooks',
    slug: 'migration-playbooks',
    path: 'migration-playbooks',
    method: 'migrationPlaybooks',
    routeName: 'migrationPlaybooks',
    label: 'Migration Playbooks',
    group: 'adoption-change',
    icon: 'tabler-route-alt-left',
    description: 'Compatibility-preserving migrations to, from, and within the Admin API.',
    keywords: ['migration', 'playbook', 'compatibility', 'refactor', 'upgrade'],
    aliases: ['migration playbooks'],
  },
  {
    id: 'rawmongo-admin-contract-tests',
    slug: 'contract-tests',
    path: 'contract-tests',
    method: 'contractTests',
    routeName: 'contractTests',
    label: 'Contract Tests',
    group: 'verification',
    icon: 'tabler-test-pipe',
    badge: 'CI',
    badgeTone: 'info',
    description: 'Executable contracts, conformance tests, upgrade safeguards, and behaviors that must remain stable.',
    keywords: ['contract tests', 'conformance', 'ci', 'upgrade', 'compatibility'],
    aliases: ['contract-test', 'contract test'],
  },
  {
    id: 'rawmongo-admin-type-surface',
    slug: 'type-surface',
    path: 'type-surface',
    method: 'typeSurface',
    routeName: 'typeSurface',
    label: 'Type Surface',
    group: 'verification',
    icon: 'tabler-braces',
    description: 'Source-faithful editor contracts, declaration guidance, and generated API documentation types.',
    keywords: ['types', 'typescript', 'd.ts', 'editor', 'contracts'],
    aliases: ['type surface'],
  },
  {
    id: 'rawmongo-admin-source',
    slug: 'source',
    path: 'source',
    method: 'source',
    routeName: 'source',
    label: 'Source Walkthrough',
    group: 'verification',
    icon: 'tabler-code',
    badge: 'Maintainer',
    badgeTone: 'secondary',
    description: 'A maintainer-oriented walkthrough of Admin and the surrounding execution pipeline.',
    keywords: ['source', 'walkthrough', 'maintainer', 'admin.js', 'refactor'],
  },
  {
    id: 'rawmongo-admin-final-audit',
    slug: 'final-audit',
    path: 'final-audit',
    method: 'finalAudit',
    routeName: 'finalAudit',
    label: 'Final Audit',
    group: 'verification',
    icon: 'tabler-shield-check',
    description: 'A final decision checklist, compatibility audit, and release-readiness summary.',
    keywords: ['audit', 'checklist', 'release', 'verification', 'final'],
  },
  {
    id: 'rawmongo-admin-faq',
    slug: 'faq',
    path: 'faq',
    method: 'faq',
    routeName: 'faq',
    label: 'Frequently Asked Questions',
    group: 'help',
    icon: 'tabler-help-circle',
    description: 'Practical answers about construction, routing, sessions, returns, safety, and common mistakes.',
    keywords: ['faq', 'questions', 'answers', 'help', 'troubleshooting'],
  },
]);

export const RAWMONGO_ADMIN_GROUPS = deepFreeze([
  {
    id: 'rawmongo-admin-group-start',
    key: 'start',
    label: 'Start Here',
  },
  {
    id: 'rawmongo-admin-group-foundations',
    key: 'foundations',
    label: 'Foundations',
  },
  {
    id: 'rawmongo-admin-group-api-usage',
    key: 'api-usage',
    label: 'API & Usage',
  },
  {
    id: 'rawmongo-admin-group-integration',
    key: 'integration',
    label: 'Framework Integration',
  },
  {
    id: 'rawmongo-admin-group-security-operations',
    key: 'security-operations',
    label: 'Security & Operations',
  },
  {
    id: 'rawmongo-admin-group-adoption-change',
    key: 'adoption-change',
    label: 'Adoption & Change',
  },
  {
    id: 'rawmongo-admin-group-verification',
    key: 'verification',
    label: 'Verification & Maintenance',
  },
  {
    id: 'rawmongo-admin-group-help',
    key: 'help',
    label: 'Help',
  },
]);

const EXPECTED_PAGE_SLUGS = deepFreeze([
  'index',
  'landing',
  'main-features',
  'core-philosophy',
  'mental-model',
  'exhaustive-api',
  'configuration',
  'command',
  'recipes',
  'reference',
  'integration',
  'service-provider',
  'security',
  'performance',
  'observability',
  'production-runbooks',
  'enterprise-adoption',
  'migration-playbooks',
  'contract-tests',
  'type-surface',
  'source',
  'final-audit',
  'faq',
]);

export function validateRawMongoAdminCatalog(items = RAWMONGO_ADMIN_PAGES) {
  const errors = [];
  const ids = new Set();
  const slugs = new Set();
  const paths = new Set();
  const methods = new Set();
  const groups = new Set(RAWMONGO_ADMIN_GROUPS.map((group) => group.key));

  if (!Array.isArray(items)) {
    throw new TypeError('RawMongo Admin page catalogue must be an array.');
  }

  for (const [index, item] of items.entries()) {
    const location = `RAWMONGO_ADMIN_PAGES[${index}]`;

    if (!item || typeof item !== 'object') {
      errors.push(`${location} must be an object.`);
      continue;
    }

    if (!item.id) errors.push(`${location} is missing id.`);
    if (!item.slug) errors.push(`${location} is missing slug.`);
    if (!item.method) errors.push(`${location} is missing controller method.`);
    if (!item.routeName) errors.push(`${location} is missing routeName.`);
    if (!item.label) errors.push(`${location} is missing label.`);
    if (!groups.has(item.group)) {
      errors.push(`${location} uses unknown group '${item.group}'.`);
    }

    if (item.id && ids.has(item.id)) errors.push(`${location} duplicates id '${item.id}'.`);
    if (item.slug && slugs.has(item.slug)) errors.push(`${location} duplicates slug '${item.slug}'.`);
    if (item.method && methods.has(item.method)) errors.push(`${location} duplicates method '${item.method}'.`);

    const path = String(item.path ?? '');
    if (paths.has(path)) errors.push(`${location} duplicates path '${path}'.`);

    if (item.id) ids.add(item.id);
    if (item.slug) slugs.add(item.slug);
    if (item.method) methods.add(item.method);
    paths.add(path);
  }

  for (const slug of EXPECTED_PAGE_SLUGS) {
    if (!slugs.has(slug)) errors.push(`Missing canonical RawMongo Admin page '${slug}'.`);
  }

  for (const slug of slugs) {
    if (!EXPECTED_PAGE_SLUGS.includes(slug)) {
      errors.push(`Unexpected RawMongo Admin page '${slug}'.`);
    }
  }

  if (errors.length > 0) {
    const error = new Error(`Invalid RawMongo Admin page catalogue:\n- ${errors.join('\n- ')}`);
    error.code = 'RAWMONGO_ADMIN_CATALOG_INVALID';
    error.details = errors;
    throw error;
  }

  return true;
}

export function rawMongoAdminPage(slugOrAlias) {
  const normalized = String(slugOrAlias || '').trim().toLowerCase();
  if (!normalized) return null;

  return RAWMONGO_ADMIN_PAGES.find((item) => {
    if (item.slug === normalized) return true;
    if (String(item.id || '').toLowerCase() === normalized) return true;
    if (String(item.method || '').toLowerCase() === normalized) return true;
    if (String(item.routeName || '').toLowerCase() === normalized) return true;

    return (item.aliases || []).some(
      (alias) => String(alias).trim().toLowerCase() === normalized,
    );
  }) || null;
}

validateRawMongoAdminCatalog();

export default RAWMONGO_ADMIN_PAGES;
