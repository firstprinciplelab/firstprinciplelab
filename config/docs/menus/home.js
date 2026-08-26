'use strict';
// config/docs/menus/home.js
import {
  createDocsMenuBuilder,
  finalizeDocsMenu,
} from './menu-utils.js';

import {
  createPrimitiveModulesMenu,
  RAWNODE_PRIMITIVE_MODULES,
} from './primitives/index.js';

function envBool(name, fallback = false) {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  return ['1', 'true', 'yes', 'on', 'enabled'].includes(
    String(value).trim().toLowerCase(),
  );
}

/**
 * Build the official RawNode home documentation sidebar.
 *
 * Curated guides and the primitive-module catalogue are intentionally
 * separated. Guide links point to focused learning material, while every
 * first-class package appears exactly once in the Primitive Modules section.
 *
 * @param {object} [options]
 * @param {string} [options.version]
 * @param {string} [options.basePath]
 * @param {string} [options.githubUrl]
 * @param {string} [options.websiteUrl]
 * @param {string} [options.communityUrl]
 * @param {boolean} [options.showRoadmap]
 * @param {boolean} [options.showBenchmarks]
 * @param {boolean} [options.showAllPrimitiveModules]
 * @param {string[]|string} [options.disabledPrimitiveModules]
 * @param {Record<string, object>} [options.primitiveModuleOverrides]
 * @returns {ReadonlyArray<object>}
 */
export function createHomeSidebar(options = {}) {
  const version = String(
    options.version || process.env.DOCS_VERSION || '1.x',
  ).trim();

  const basePath =
    options.basePath ||
    process.env.DOCS_BASE_PATH ||
    `/docs/${version}`;

  const githubUrl =
    options.githubUrl ||
    process.env.DOCS_GITHUB_URL ||
    'https://github.com/rawnode';

  const websiteUrl =
    options.websiteUrl ||
    process.env.DOCS_WEBSITE_URL ||
    'https://rawnodejs.com';

  const communityUrl =
    options.communityUrl ||
    process.env.DOCS_COMMUNITY_URL ||
    `${githubUrl}/discussions`;

  const showRoadmap =
    options.showRoadmap ?? envBool('DOCS_SHOW_ROADMAP', true);

  const showBenchmarks =
    options.showBenchmarks ?? envBool('DOCS_SHOW_BENCHMARKS', true);

  const showAllPrimitiveModules =
    options.showAllPrimitiveModules !== false;

  const { header, divider, link, group } = createDocsMenuBuilder({
    basePath,
  });

  const primitiveModules = createPrimitiveModulesMenu({
    version,
    basePath,
    showAll: showAllPrimitiveModules,
    respectEnvironment: options.respectPrimitiveEnvironment === true,
    hiddenModules: options.hiddenPrimitiveModules,
    disabledModules: options.disabledPrimitiveModules,
    moduleOverrides: options.primitiveModuleOverrides,
  });

  const menu = [
    // -----------------------------------------------------------------------
    // Start Here
    // -----------------------------------------------------------------------
    header('start-here', 'Start Here'),

    link('home', 'Documentation Home', '/', {
      icon: 'tabler-home',
      description: 'RawNode documentation landing page.',
      keywords: ['home', 'documentation', 'rawnode'],
    }),

    group('getting-started', 'Getting Started', {
      icon: 'tabler-rocket',
      description: 'Install RawNode and ship your first application.',
      children: [
        link('introduction', 'Introduction', 'introduction', {
          icon: 'tabler-book-2',
        }),
        link('requirements', 'Requirements', 'requirements', {
          icon: 'tabler-list-check',
        }),
        link('installation', 'Installation', 'installation', {
          icon: 'tabler-download',
        }),
        link('quick-start', 'Quick Start', 'quick-start', {
          icon: 'tabler-bolt',
          badge: 'Start',
          badgeTone: 'success',
        }),
        link('directory-structure', 'Directory Structure', 'directory-structure', {
          icon: 'tabler-folders',
        }),
        link('configuration', 'Configuration', 'configuration', {
          icon: 'tabler-settings',
        }),
        link('upgrade-guide', 'Upgrade Guide', 'upgrade-guide', {
          icon: 'tabler-arrow-big-up-lines',
        }),
      ],
    }),

    // -----------------------------------------------------------------------
    // Curated cross-module guides
    // -----------------------------------------------------------------------
    header('core-framework', 'Core Framework'),

    group('architecture', 'Architecture', {
      icon: 'tabler-topology-star-3',
      description: 'Understand application, request, provider, and error lifecycles.',
      children: [
        link('architecture-overview', 'Overview', 'architecture', {
          icon: 'tabler-layout-dashboard',
        }),
        link(
          'application-lifecycle',
          'Application Lifecycle',
          'architecture/application-lifecycle',
        ),
        link(
          'request-lifecycle',
          'Request Lifecycle',
          'architecture/request-lifecycle',
        ),
        link(
          'service-container',
          'Service Container',
          'foundation/service-container',
        ),
        link(
          'service-providers',
          'Service Providers',
          'foundation/providers',
        ),
        link('bootstrapper', 'Bootstrapper', 'foundation/bootstrapper'),
        link('core-events', 'Domain Events', 'architecture/events'),
        link('error-handling', 'Error Handling', 'architecture/errors'),
      ],
    }),

    group('http-guides', 'HTTP Guides', {
      icon: 'tabler-route',
      description:
        'Cross-cutting HTTP guides. Primitive package overviews are listed below.',
      children: [
        group('routing-guides', 'Routing', {
          icon: 'tabler-route',
          children: [
            link('routing-basics', 'Basic Routes', 'http/routing'),
            link('route-groups', 'Route Groups', 'http/routing/groups'),
            link('named-routes', 'Named Routes', 'http/routing/named-routes'),
            link('route-constraints', 'Constraints', 'http/routing/constraints'),
            link(
              'routing-middleware',
              'Middleware Pipelines',
              'http/routing/middleware',
            ),
            link('radix-router', 'Radix Router', 'http/routing/radix-trie'),
          ],
        }),
        link('requests', 'Requests', 'http/requests'),
        link('responses', 'Responses', 'http/responses'),
        link('middleware', 'Middleware', 'http/middleware'),
        link('http-validation', 'Request Validation', 'http/validation'),
        link('http-sessions', 'HTTP Sessions', 'http/sessions'),
        link('uploads', 'Uploads', 'http/uploads'),
        link('rate-limiting', 'Rate Limiting', 'http/rate-limiting'),
        link('cors', 'CORS', 'http/cors'),
        link('multi-protocol-overview', 'Multi-Protocol Architecture', 'protocols'),
      ],
    }),

    group('frontend-guides', 'View & Browser Guides', {
      icon: 'tabler-browser',
      description: 'Layouts, Markdown, SDSPA, assets, and browser integration.',
      children: [
        link('view-components-guide', 'Layouts & Components', 'view/components'),
        link('markdown-docs', 'Markdown Views', 'view/markdown'),
        link('sdspa', 'SDSPA', 'sdspa'),
        link('frontend-assets', 'Assets', 'frontend/assets'),
        link('browser-security', 'Browser Security', 'security/browser'),
      ],
    }),

    // -----------------------------------------------------------------------
    // Complete primitive-module directory
    // -----------------------------------------------------------------------
    header('primitive-modules', 'Primitive Modules'),

    ...primitiveModules,

    // -----------------------------------------------------------------------
    // Operations and reference
    // -----------------------------------------------------------------------
    header('operations-quality', 'Operations & Quality'),

    group('operations', 'Operations', {
      icon: 'tabler-server-cog',
      children: [
        link('testing-guide', 'Testing Guide', 'testing'),
        link('deployment', 'Deployment', 'deployment'),
        link('clustering', 'Clustering & Process Management', 'deployment/clustering'),
        link('observability', 'Observability', 'operations/observability'),
        link('health-metrics', 'Health & Metrics', 'operations/health-metrics'),
        link('performance', 'Performance', 'performance'),
        link('security-guide', 'Security Guide', 'security'),
        link('production-checklist', 'Production Checklist', 'production-checklist'),
        link('troubleshooting', 'Troubleshooting', 'troubleshooting'),
      ],
    }),

    header('reference', 'Reference'),

    link('api-reference', 'API Reference', 'api', {
      icon: 'tabler-braces',
      description: 'Classes, methods, signatures, and return types.',
    }),

    // Keep reference URLs distinct from primitive package overview URLs.
    link('cli-reference', 'CLI Reference', 'reference/cli', {
      icon: 'tabler-terminal-2',
    }),

    link('config-reference', 'Configuration Reference', 'reference/configuration', {
      icon: 'tabler-adjustments-horizontal',
    }),

    link('events-reference', 'Events Reference', 'reference/events', {
      icon: 'tabler-bell-code',
    }),

    link('error-codes', 'Error Codes', 'reference/errors', {
      icon: 'tabler-alert-triangle',
    }),

    link('changelog', 'Changelog', 'changelog', {
      icon: 'tabler-history',
    }),

    link('benchmarks', 'Benchmarks', 'benchmarks', {
      icon: 'tabler-gauge',
      hidden: !showBenchmarks,
    }),

    link('roadmap', 'Roadmap', 'roadmap', {
      icon: 'tabler-road',
      hidden: !showRoadmap,
    }),

    divider('external-links'),

    link('rawnode-website', 'RawNode Website', websiteUrl, {
      icon: 'tabler-external-link',
    }),

    link('github', 'GitHub', githubUrl, {
      icon: 'tabler-brand-github',
    }),

    link('community', 'Community', communityUrl, {
      icon: 'tabler-messages',
    }),
  ];

  return finalizeDocsMenu(menu, { maxDepth: 12 });
}

export const HOME_SIDEBAR = createHomeSidebar({
  showAllPrimitiveModules: true,
});

export { RAWNODE_PRIMITIVE_MODULES };

export default HOME_SIDEBAR;
