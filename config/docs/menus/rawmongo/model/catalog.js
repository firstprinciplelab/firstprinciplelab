'use strict';

// config/docs/menus/rawmongo/model/catalog.js

import { deepFreeze } from '../../menu-utils.js';

/**
 * Canonical RawMongo Model documentation-page catalogue.
 *
 * Page identity lives here so routes, controllers, navigation, search,
 * sitemaps, previous/next links, view warming, and content conformance all
 * consume one deterministic source of truth.
 */
export const RAWMONGO_MODEL_PAGES = deepFreeze([
  {
    id: 'rawmongo-model-index',
    slug: 'index',
    path: '',
    method: 'index',
    routeName: 'index',
    view: 'docs.rawmongo.model.index',
    source: 'resources/views/docs/rawmongo/model/index.md',
    docPath: 'rawmongo/model',
    title: 'RawMongo Model',
    label: 'RawMongo Model',
    group: 'introduction',
    order: 10,
    tocDepth: 4,
    icon: 'tabler-cube',
    badge: 'Start',
    badgeTone: 'success',
    description: 'Introduction to the RawMongo Model context, its purpose, scope, and place in the RawMongo architecture.',
    keywords: ['model', 'introduction', 'orm', 'rawmongo'],
    aliases: ['introduction', 'home', 'landing'],
  },
  {
    id: 'rawmongo-model-quick-start',
    slug: 'quick-start',
    path: 'quick-start',
    method: 'quickStart',
    routeName: 'quickStart',
    view: 'docs.rawmongo.model.quick-start',
    source: 'resources/views/docs/rawmongo/model/quick-start.md',
    docPath: 'rawmongo/model/quick-start',
    title: 'RawMongo Model — Quick Start',
    label: 'Quick Start',
    group: 'introduction',
    order: 20,
    tocDepth: 4,
    icon: 'tabler-bolt',
    badge: 'Start',
    badgeTone: 'info',
    description: 'Build and use a minimal RawMongo Model through the shortest supported documentation path.',
    keywords: ['quick start', 'model', 'getting started'],
    aliases: ['quickstart', 'getting-started'],
  },
  {
    id: 'rawmongo-model-overview',
    slug: 'overview',
    path: 'overview',
    method: 'overview',
    routeName: 'overview',
    view: 'docs.rawmongo.model.overview',
    source: 'resources/views/docs/rawmongo/model/overview.md',
    docPath: 'rawmongo/model/overview',
    title: 'RawMongo Model — Overview',
    label: 'Overview',
    group: 'introduction',
    order: 30,
    tocDepth: 4,
    icon: 'tabler-map',
    badge: 'Guide',
    description: 'Map the Model surface, lifecycle, responsibilities, and related RawMongo primitives.',
    keywords: ['overview', 'model lifecycle', 'api map'],
  },
  {
    id: 'rawmongo-model-anatomy',
    slug: 'anatomy',
    path: 'anatomy',
    method: 'anatomy',
    routeName: 'anatomy',
    view: 'docs.rawmongo.model.anatomy',
    source: 'resources/views/docs/rawmongo/model/anatomy.md',
    docPath: 'rawmongo/model/anatomy',
    title: 'RawMongo Model — Anatomy',
    label: 'Anatomy',
    group: 'deep-dive',
    order: 40,
    tocDepth: 4,
    icon: 'tabler-anatomy',
    description: 'Examine the structural parts and responsibilities of a RawMongo Model definition.',
    keywords: ['anatomy', 'structure', 'model class'],
  },
  {
    id: 'rawmongo-model-appendix',
    slug: 'appendix',
    path: 'appendix',
    method: 'appendix',
    routeName: 'appendix',
    view: 'docs.rawmongo.model.appendix',
    source: 'resources/views/docs/rawmongo/model/appendix.md',
    docPath: 'rawmongo/model/appendix',
    title: 'RawMongo Model — Appendix',
    label: 'Appendix',
    group: 'deep-dive',
    order: 50,
    tocDepth: 4,
    icon: 'tabler-notebook',
    description: 'Supplemental tables, terminology, compatibility notes, and reference material.',
    keywords: ['appendix', 'reference', 'terminology'],
  },
  {
    id: 'rawmongo-model-blueprints',
    slug: 'blueprints',
    path: 'blueprints',
    method: 'blueprints',
    routeName: 'blueprints',
    view: 'docs.rawmongo.model.blueprints',
    source: 'resources/views/docs/rawmongo/model/blueprints.md',
    docPath: 'rawmongo/model/blueprints',
    title: 'RawMongo Model — Blueprints',
    label: 'Blueprints',
    group: 'deep-dive',
    order: 60,
    tocDepth: 4,
    icon: 'tabler-template',
    description: 'Reusable Model-oriented documentation blueprints and implementation patterns.',
    keywords: ['blueprints', 'patterns', 'templates'],
  },
  {
    id: 'rawmongo-model-choosing',
    slug: 'choosing',
    path: 'choosing',
    method: 'choosing',
    routeName: 'choosing',
    view: 'docs.rawmongo.model.choosing',
    source: 'resources/views/docs/rawmongo/model/choosing.md',
    docPath: 'rawmongo/model/choosing',
    title: 'RawMongo Model — Choosing',
    label: 'Choosing',
    group: 'deep-dive',
    order: 70,
    tocDepth: 4,
    icon: 'tabler-git-compare',
    description: 'Choose the appropriate Model patterns and boundaries for an application domain.',
    keywords: ['choosing', 'tradeoffs', 'design'],
  },
  {
    id: 'rawmongo-model-configuration',
    slug: 'configuration',
    path: 'configuration',
    method: 'configuration',
    routeName: 'configuration',
    view: 'docs.rawmongo.model.configuration',
    source: 'resources/views/docs/rawmongo/model/configuration.md',
    docPath: 'rawmongo/model/configuration',
    title: 'RawMongo Model — Configuration',
    label: 'Configuration',
    group: 'deep-dive',
    order: 80,
    tocDepth: 4,
    icon: 'tabler-settings-code',
    description: 'Configure Model behavior and its surrounding RawMongo integration contract.',
    keywords: ['configuration', 'options', 'environment'],
  },
  {
    id: 'rawmongo-model-edge-cases',
    slug: 'edge-cases',
    path: 'edge-cases',
    method: 'edgeCases',
    routeName: 'edgeCases',
    view: 'docs.rawmongo.model.edge-cases',
    source: 'resources/views/docs/rawmongo/model/edge-cases.md',
    docPath: 'rawmongo/model/edge-cases',
    title: 'RawMongo Model — Edge Cases',
    label: 'Edge Cases',
    group: 'deep-dive',
    order: 90,
    tocDepth: 4,
    icon: 'tabler-alert-triangle',
    description: 'Recognize unusual inputs, lifecycle boundaries, compatibility cases, and failure edges.',
    keywords: ['edge cases', 'boundaries', 'compatibility'],
    aliases: ['edges'],
  },
  {
    id: 'rawmongo-model-error-handling',
    slug: 'error-handling',
    path: 'error-handling',
    method: 'errorHandling',
    routeName: 'errorHandling',
    view: 'docs.rawmongo.model.error-handling',
    source: 'resources/views/docs/rawmongo/model/error-handling.md',
    docPath: 'rawmongo/model/error-handling',
    title: 'RawMongo Model — Error Handling',
    label: 'Error Handling',
    group: 'deep-dive',
    order: 100,
    tocDepth: 4,
    icon: 'tabler-exclamation-circle',
    description: 'Handle Model failures deliberately and preserve useful operational context.',
    keywords: ['errors', 'exceptions', 'failure handling'],
    aliases: ['errors'],
  },
  {
    id: 'rawmongo-model-invariants',
    slug: 'invariants',
    path: 'invariants',
    method: 'invariants',
    routeName: 'invariants',
    view: 'docs.rawmongo.model.invariants',
    source: 'resources/views/docs/rawmongo/model/invariants.md',
    docPath: 'rawmongo/model/invariants',
    title: 'RawMongo Model — Invariants',
    label: 'Invariants',
    group: 'deep-dive',
    order: 110,
    tocDepth: 4,
    icon: 'tabler-shield-check',
    description: 'Define and preserve the invariants expected across Model state and operations.',
    keywords: ['invariants', 'contracts', 'correctness'],
  },
  {
    id: 'rawmongo-model-mental-model',
    slug: 'mental-model',
    path: 'mental-model',
    method: 'mentalModel',
    routeName: 'mentalModel',
    view: 'docs.rawmongo.model.mental-model',
    source: 'resources/views/docs/rawmongo/model/mental-model.md',
    docPath: 'rawmongo/model/mental-model',
    title: 'RawMongo Model — Mental Model',
    label: 'Mental Model',
    group: 'deep-dive',
    order: 120,
    tocDepth: 4,
    icon: 'tabler-brain',
    description: 'Develop a precise mental model for how RawMongo Model participates in application flow.',
    keywords: ['mental model', 'architecture', 'flow'],
  },
  {
    id: 'rawmongo-model-observability',
    slug: 'observability',
    path: 'observability',
    method: 'observability',
    routeName: 'observability',
    view: 'docs.rawmongo.model.observability',
    source: 'resources/views/docs/rawmongo/model/observability.md',
    docPath: 'rawmongo/model/observability',
    title: 'RawMongo Model — Observability',
    label: 'Observability',
    group: 'deep-dive',
    order: 130,
    tocDepth: 4,
    icon: 'tabler-activity-heartbeat',
    description: 'Observe Model operations through diagnostics, metrics, logs, and surrounding context.',
    keywords: ['observability', 'metrics', 'logs', 'diagnostics'],
  },
  {
    id: 'rawmongo-model-performance',
    slug: 'performance',
    path: 'performance',
    method: 'performance',
    routeName: 'performance',
    view: 'docs.rawmongo.model.performance',
    source: 'resources/views/docs/rawmongo/model/performance.md',
    docPath: 'rawmongo/model/performance',
    title: 'RawMongo Model — Performance',
    label: 'Performance',
    group: 'deep-dive',
    order: 140,
    tocDepth: 4,
    icon: 'tabler-gauge',
    description: 'Reason about Model performance, allocation, query flow, and production measurement.',
    keywords: ['performance', 'benchmark', 'optimization'],
  },
  {
    id: 'rawmongo-model-proxy-apis',
    slug: 'proxy-apis',
    path: 'proxy-apis',
    method: 'proxyApis',
    routeName: 'proxyApis',
    view: 'docs.rawmongo.model.proxy-apis',
    source: 'resources/views/docs/rawmongo/model/proxy-apis.md',
    docPath: 'rawmongo/model/proxy-apis',
    title: 'RawMongo Model — Proxy APIs',
    label: 'Proxy APIs',
    group: 'deep-dive',
    order: 150,
    tocDepth: 4,
    icon: 'tabler-arrows-random',
    description: 'Understand Model proxy surfaces and the contracts exposed through delegated APIs.',
    keywords: ['proxy api', 'delegation', 'api'],
    aliases: ['proxies'],
  },
  {
    id: 'rawmongo-model-refactoring',
    slug: 'refactoring',
    path: 'refactoring',
    method: 'refactoring',
    routeName: 'refactoring',
    view: 'docs.rawmongo.model.refactoring',
    source: 'resources/views/docs/rawmongo/model/refactoring.md',
    docPath: 'rawmongo/model/refactoring',
    title: 'RawMongo Model — Refactoring',
    label: 'Refactoring',
    group: 'deep-dive',
    order: 160,
    tocDepth: 4,
    icon: 'tabler-transform',
    description: 'Refactor Model code without losing domain intent, compatibility, or operational safety.',
    keywords: ['refactoring', 'migration', 'maintenance'],
  },
  {
    id: 'rawmongo-model-relationships',
    slug: 'relationships',
    path: 'relationships',
    method: 'relationships',
    routeName: 'relationships',
    view: 'docs.rawmongo.model.relationships',
    source: 'resources/views/docs/rawmongo/model/relationships.md',
    docPath: 'rawmongo/model/relationships',
    title: 'RawMongo Model — Relationships',
    label: 'Relationships',
    group: 'deep-dive',
    order: 170,
    tocDepth: 4,
    icon: 'tabler-hierarchy-2',
    description: 'Model relationships, ownership boundaries, navigation, and related query behavior.',
    keywords: ['relationships', 'associations', 'relations'],
  },
  {
    id: 'rawmongo-model-security',
    slug: 'security',
    path: 'security',
    method: 'security',
    routeName: 'security',
    view: 'docs.rawmongo.model.security',
    source: 'resources/views/docs/rawmongo/model/security.md',
    docPath: 'rawmongo/model/security',
    title: 'RawMongo Model — Security',
    label: 'Security',
    group: 'deep-dive',
    order: 180,
    tocDepth: 4,
    icon: 'tabler-shield-lock',
    description: 'Protect Model inputs, data boundaries, authorization assumptions, and sensitive state.',
    keywords: ['security', 'authorization', 'data protection'],
  },
  {
    id: 'rawmongo-model-testing',
    slug: 'testing',
    path: 'testing',
    method: 'testing',
    routeName: 'testing',
    view: 'docs.rawmongo.model.testing',
    source: 'resources/views/docs/rawmongo/model/testing.md',
    docPath: 'rawmongo/model/testing',
    title: 'RawMongo Model — Testing',
    label: 'Testing',
    group: 'deep-dive',
    order: 190,
    tocDepth: 4,
    icon: 'tabler-test-pipe',
    description: 'Test Model behavior, contracts, edge cases, and integration boundaries.',
    keywords: ['testing', 'tests', 'verification'],
  },
  {
    id: 'rawmongo-model-traces',
    slug: 'traces',
    path: 'traces',
    method: 'traces',
    routeName: 'traces',
    view: 'docs.rawmongo.model.traces',
    source: 'resources/views/docs/rawmongo/model/traces.md',
    docPath: 'rawmongo/model/traces',
    title: 'RawMongo Model — Traces',
    label: 'Traces',
    group: 'deep-dive',
    order: 200,
    tocDepth: 4,
    icon: 'tabler-route-alt-left',
    description: 'Follow end-to-end Model execution paths and correlate them with request context.',
    keywords: ['traces', 'execution flow', 'diagnostics'],
  },
]);

export const RAWMONGO_MODEL_GROUPS = deepFreeze([
  {
    id: 'rawmongo-model-group-introduction',
    key: 'introduction',
    label: 'Introduction',
  },
  {
    id: 'rawmongo-model-group-deep-dive',
    key: 'deep-dive',
    label: 'Dig Deeper',
  },
]);

const EXPECTED_PAGE_SLUGS = deepFreeze([
  'index',
  'quick-start',
  'overview',
  'anatomy',
  'appendix',
  'blueprints',
  'choosing',
  'configuration',
  'edge-cases',
  'error-handling',
  'invariants',
  'mental-model',
  'observability',
  'performance',
  'proxy-apis',
  'refactoring',
  'relationships',
  'security',
  'testing',
  'traces',
]);

function clean(value) {
  return String(value ?? '').trim();
}

function normalizedBasePath(options = {}) {
  const version = clean(options.version || '1.x') || '1.x';
  const docsRoot = clean(options.docsRoot || `/docs/${version}`)
    .replace(/\/+$/, '');

  return clean(options.basePath || `${docsRoot}/rawmongo/model`)
    .replace(/\/+$/, '');
}

export function rawMongoModelPageUrl(pageOrSlug, options = {}) {
  const page = typeof pageOrSlug === 'object'
    ? pageOrSlug
    : rawMongoModelPage(pageOrSlug);

  if (!page) return null;

  const basePath = normalizedBasePath(options);
  return page.path ? `${basePath}/${page.path}` : basePath;
}

export function rawMongoModelPage(slugOrAlias) {
  const normalized = clean(slugOrAlias).toLowerCase();
  if (!normalized) return null;

  return RAWMONGO_MODEL_PAGES.find((page) => {
    if (page.slug === normalized) return true;
    if (String(page.id || '').toLowerCase() === normalized) return true;
    if (String(page.method || '').toLowerCase() === normalized) return true;
    if (String(page.routeName || '').toLowerCase() === normalized) return true;
    if (String(page.path || '').toLowerCase() === normalized) return true;

    return (page.aliases || []).some(
      (alias) => clean(alias).toLowerCase() === normalized,
    );
  }) || null;
}

export function rawMongoModelPageByMethod(method) {
  const normalized = clean(method);
  return RAWMONGO_MODEL_PAGES.find(
    (page) => page.method === normalized,
  ) || null;
}

export function rawMongoModelSequence(pageOrSlug, options = {}) {
  const current = typeof pageOrSlug === 'object'
    ? pageOrSlug
    : rawMongoModelPage(pageOrSlug);

  if (!current) {
    return Object.freeze({
      index: -1,
      total: RAWMONGO_MODEL_PAGES.length,
      current: null,
      previous: null,
      next: null,
    });
  }

  const index = RAWMONGO_MODEL_PAGES.indexOf(current);
  const previousPage = index > 0
    ? RAWMONGO_MODEL_PAGES[index - 1]
    : null;
  const nextPage = index >= 0 && index < RAWMONGO_MODEL_PAGES.length - 1
    ? RAWMONGO_MODEL_PAGES[index + 1]
    : null;

  const decorate = (page) => page
    ? Object.freeze({
        ...page,
        url: rawMongoModelPageUrl(page, options),
      })
    : null;

  return Object.freeze({
    index,
    total: RAWMONGO_MODEL_PAGES.length,
    current: decorate(current),
    previous: decorate(previousPage),
    next: decorate(nextPage),
  });
}

export function validateRawMongoModelCatalog(
  items = RAWMONGO_MODEL_PAGES,
) {
  if (!Array.isArray(items)) {
    throw new TypeError('RawMongo Model page catalogue must be an array.');
  }

  const errors = [];
  const ids = new Set();
  const slugs = new Set();
  const paths = new Set();
  const methods = new Set();
  const routeNames = new Set();
  const views = new Set();
  const docPaths = new Set();
  const groups = new Set(
    RAWMONGO_MODEL_GROUPS.map((group) => group.key),
  );

  let previousOrder = -1;

  for (const [index, item] of items.entries()) {
    const location = `RAWMONGO_MODEL_PAGES[${index}]`;

    if (!item || typeof item !== 'object') {
      errors.push(`${location} must be an object.`);
      continue;
    }

    for (const key of [
      'id',
      'slug',
      'method',
      'routeName',
      'view',
      'source',
      'docPath',
      'title',
      'label',
      'group',
    ]) {
      if (!clean(item[key])) errors.push(`${location} is missing ${key}.`);
    }

    if (!groups.has(item.group)) {
      errors.push(`${location} uses unknown group '${item.group}'.`);
    }

    const order = Number(item.order);
    if (!Number.isSafeInteger(order) || order <= previousOrder) {
      errors.push(`${location} order must be a strictly increasing integer.`);
    }
    previousOrder = order;

    const fields = [
      ['id', item.id, ids],
      ['slug', item.slug, slugs],
      ['path', String(item.path ?? ''), paths],
      ['method', item.method, methods],
      ['routeName', item.routeName, routeNames],
      ['view', item.view, views],
      ['docPath', item.docPath, docPaths],
    ];

    for (const [name, value, set] of fields) {
      if (set.has(value)) {
        errors.push(`${location} duplicates ${name} '${value}'.`);
      }
      set.add(value);
    }

    const expectedPath = item.slug === 'index' ? '' : item.slug;
    if (String(item.path ?? '') !== expectedPath) {
      errors.push(
        `${location} path must be '${expectedPath}' for slug '${item.slug}'.`,
      );
    }

    const expectedDocPath = item.slug === 'index'
      ? 'rawmongo/model'
      : `rawmongo/model/${item.slug}`;

    if (item.docPath !== expectedDocPath) {
      errors.push(
        `${location} docPath must be '${expectedDocPath}'.`,
      );
    }

    const expectedView = item.slug === 'index'
      ? 'docs.rawmongo.model.index'
      : `docs.rawmongo.model.${item.slug}`;

    if (item.view !== expectedView) {
      errors.push(`${location} view must be '${expectedView}'.`);
    }
  }

  if (items.length !== EXPECTED_PAGE_SLUGS.length) {
    errors.push(
      `Expected ${EXPECTED_PAGE_SLUGS.length} Model pages, received ${items.length}.`,
    );
  }

  for (const slug of EXPECTED_PAGE_SLUGS) {
    if (!slugs.has(slug)) {
      errors.push(`Missing canonical RawMongo Model page '${slug}'.`);
    }
  }

  for (const slug of slugs) {
    if (!EXPECTED_PAGE_SLUGS.includes(slug)) {
      errors.push(`Unexpected RawMongo Model page '${slug}'.`);
    }
  }

  if (errors.length > 0) {
    const error = new Error(
      `Invalid RawMongo Model page catalogue:\n- ${errors.join('\n- ')}`,
    );
    error.code = 'RAWMONGO_MODEL_CATALOG_INVALID';
    error.details = errors;
    throw error;
  }

  return true;
}

validateRawMongoModelCatalog();

export default RAWMONGO_MODEL_PAGES;
