'use strict';

// config/docs/menus/primitives/catalog.js

import { deepFreeze } from '../menu-utils.js';

/**
 * Canonical top-level groups for the RawNode primitive-module directory.
 * The order here is the order rendered in the documentation sidebar.
 */
export const RAWNODE_PRIMITIVE_GROUPS = deepFreeze({
  runtime: {
    id: 'primitive-group-runtime',
    label: 'Foundation & Runtime',
    icon: 'tabler-building-arch',
    description:
      'Application lifecycle, native primitives, unified composition, configuration, and environment loading.',
    order: 10,
  },

  networking: {
    id: 'primitive-group-networking',
    label: 'HTTP & Networking',
    icon: 'tabler-network',
    description:
      'HTTP servers, the framework HTTP layer, WebSocket, TCP, UDP, and MIME utilities.',
    order: 20,
  },

  data: {
    id: 'primitive-group-data',
    label: 'Data, Storage & Cache',
    icon: 'tabler-database-cog',
    description:
      'MongoDB, BSON, Redis, caching, and the RawNode filesystem/storage runtime.',
    order: 30,
  },

  security: {
    id: 'primitive-group-security',
    label: 'Security & Identity',
    icon: 'tabler-shield-lock',
    description:
      'Authentication, authorization, sessions, hashing, JWT, and validation.',
    order: 40,
  },

  realtimeUi: {
    id: 'primitive-group-realtime-ui',
    label: 'Realtime, Reactive & Presentation',
    icon: 'tabler-broadcast',
    description:
      'Events, Live components, isomorphic reactive state, RNV views, and rich editor primitives.',
    order: 50,
  },

  tooling: {
    id: 'primitive-group-tooling',
    label: 'Developer Tooling & Operations',
    icon: 'tabler-tool',
    description:
      'CLI, console, colors, logging, testing, fixtures, and process management.',
    order: 60,
  },

  business: {
    id: 'primitive-group-business',
    label: 'Communications & Commerce',
    icon: 'tabler-building-store',
    description:
      'Mail delivery, phone utilities, and payment infrastructure.',
    order: 70,
  },
});

/**
 * Canonical list of every first-class RawNode primitive module.
 *
 * The canonical RawNode primitive catalogue contains 37 modules, including Reactive.
 * Keep this catalogue as the single source of truth for module navigation,
 * search indexing, module cards, sitemaps, and future route generation.
 */
export const RAWNODE_PRIMITIVE_MODULES = deepFreeze([
  // -------------------------------------------------------------------------
  // Foundation & Runtime
  // -------------------------------------------------------------------------
  {
    id: 'primitive-foundation',
    slug: 'foundation',
    label: 'Foundation',
    packageName: 'rawnode-foundation',
    group: 'runtime',
    order: 10,
    icon: 'tabler-building-arch',
    badge: 'Core',
    badgeTone: 'primary',
    description:
      'Application lifecycle, service container, providers, bootstrapping, and framework foundations.',
    keywords: ['foundation', 'application', 'container', 'providers', 'bootstrap'],
    aliases: ['core', 'framework-foundation'],
  },
  {
    id: 'primitive-native',
    slug: 'native',
    label: 'Native',
    packageName: 'rawnode-native',
    group: 'runtime',
    order: 20,
    icon: 'tabler-cpu',
    description:
      'Low-level Node.js-native primitives and optimized runtime building blocks.',
    keywords: ['native', 'node', 'primitives', 'runtime', 'low-level'],
    aliases: ['native-primitives'],
  },
  {
    id: 'primitive-unified',
    slug: 'unified',
    label: 'Unified',
    packageName: 'rawnode-unified',
    group: 'runtime',
    order: 30,
    icon: 'tabler-stack-2',
    badge: 'Multi-Protocol',
    badgeTone: 'info',
    description:
      'Unified composition for RawNode servers, transports, and application services.',
    keywords: ['unified', 'multi-protocol', 'composition', 'server'],
    aliases: ['unified-server'],
  },
  {
    id: 'primitive-config',
    slug: 'config',
    label: 'Config',
    packageName: 'rawnode-config',
    group: 'runtime',
    order: 40,
    icon: 'tabler-settings-cog',
    description:
      'Hierarchical application configuration, environments, namespaces, and typed access.',
    keywords: ['config', 'configuration', 'environment', 'settings'],
    aliases: ['configuration'],
  },
  {
    id: 'primitive-dotenv',
    slug: 'dotenv',
    label: 'Dotenv',
    packageName: 'rawnode-dotenv',
    group: 'runtime',
    order: 50,
    icon: 'tabler-file-settings',
    description:
      'Environment-file loading, cascading configuration, interpolation, and validation.',
    keywords: ['dotenv', 'env', 'environment', 'cascade', 'variables'],
    aliases: ['env'],
  },

  // -------------------------------------------------------------------------
  // HTTP & Networking
  // -------------------------------------------------------------------------
  {
    id: 'primitive-http',
    slug: 'http',
    label: 'HTTP',
    packageName: 'rawnode-http',
    group: 'networking',
    order: 10,
    icon: 'tabler-world-www',
    badge: 'Core',
    badgeTone: 'primary',
    description:
      'Routing, requests, responses, middleware, sessions, uploads, and application HTTP lifecycle.',
    keywords: ['http', 'router', 'request', 'response', 'middleware'],
    aliases: ['web', 'http-framework'],
  },
  {
    id: 'primitive-http-server',
    slug: 'http-server',
    label: 'HTTP Server',
    packageName: 'rawnode-http-server',
    group: 'networking',
    order: 20,
    icon: 'tabler-server',
    description:
      'Primitive high-performance HTTP server runtime and server-level controls.',
    keywords: ['http-server', 'server', 'node-http', 'transport'],
    aliases: ['server'],
  },
  {
    id: 'primitive-ws',
    slug: 'ws',
    label: 'WebSocket',
    packageName: 'rawnode-ws',
    group: 'networking',
    order: 30,
    icon: 'tabler-plug-connected',
    badge: 'Realtime',
    badgeTone: 'success',
    description:
      'Namespaces, rooms, middleware, presence, clustering, and realtime WebSocket transport.',
    keywords: ['ws', 'websocket', 'realtime', 'rooms', 'namespaces'],
    aliases: ['websocket', 'socket'],
  },
  {
    id: 'primitive-tcp',
    slug: 'tcp',
    label: 'TCP',
    packageName: 'rawnode-tcp',
    group: 'networking',
    order: 40,
    icon: 'tabler-arrows-exchange',
    description:
      'Backpressure-aware TCP servers and clients with RawNode application skins.',
    keywords: ['tcp', 'socket', 'stream', 'protocol'],
    aliases: [],
  },
  {
    id: 'primitive-udp',
    slug: 'udp',
    label: 'UDP',
    packageName: 'rawnode-udp',
    group: 'networking',
    order: 50,
    icon: 'tabler-radio',
    description:
      'Datagram transport, reliability helpers, codecs, handshakes, and UDP application APIs.',
    keywords: ['udp', 'datagram', 'protocol', 'transport'],
    aliases: [],
  },
  {
    id: 'primitive-mime',
    slug: 'mime',
    label: 'MIME',
    packageName: 'rawnode-mime',
    group: 'networking',
    order: 60,
    icon: 'tabler-file-type',
    description:
      'Fast MIME-type detection, extension mapping, content negotiation, and headers.',
    keywords: ['mime', 'content-type', 'extension', 'headers'],
    aliases: ['mime-types'],
  },

  // -------------------------------------------------------------------------
  // Data, Storage & Cache
  // -------------------------------------------------------------------------
  {
    id: 'primitive-rawmongo',
    slug: 'rawmongo',
    label: 'RawMongo',
    packageName: 'rawnode-rawmongo',
    group: 'data',
    order: 10,
    icon: 'tabler-database',
    badge: 'Popular',
    badgeTone: 'success',
    description:
      'MongoDB wire-protocol driver, shell facade, query builder, ORM, migrations, and GridFS.',
    keywords: ['rawmongo', 'mongodb', 'orm', 'query builder', 'gridfs'],
    aliases: ['mongo', 'mongodb'],
  },
  {
    id: 'primitive-bson',
    slug: 'bson',
    label: 'BSON',
    packageName: 'rawnode-bson',
    group: 'data',
    order: 20,
    icon: 'tabler-braces',
    description:
      'BSON encoding, decoding, ObjectId support, and MongoDB-compatible value primitives.',
    keywords: ['bson', 'objectid', 'mongodb', 'serialization'],
    aliases: [],
  },
  {
    id: 'primitive-redis',
    slug: 'redis',
    label: 'Redis',
    packageName: 'rawnode-redis',
    group: 'data',
    order: 30,
    icon: 'tabler-database-bolt',
    description:
      'RESP client, pipelining, pub/sub, transactions, streams, scripts, and backpressure.',
    keywords: ['redis', 'resp', 'pubsub', 'streams', 'cache'],
    aliases: [],
  },
  {
    id: 'primitive-cache',
    slug: 'cache',
    label: 'Cache',
    packageName: 'rawnode-cache',
    group: 'data',
    order: 40,
    icon: 'tabler-bolt',
    description:
      'Multi-store caching, TTL engines, invalidation, L2 coordination, and model integration.',
    keywords: ['cache', 'ttl', 'redis', 'memoization', 'invalidation'],
    aliases: ['caching'],
  },
  {
    id: 'primitive-fs',
    slug: 'fs',
    label: 'Filesystem',
    packageName: 'rawnode-fs',
    group: 'data',
    order: 50,
    icon: 'tabler-folders',
    description:
      'Mounted filesystems, private/public storage, streams, uploads, encryption, and diagnostics.',
    keywords: ['fs', 'filesystem', 'storage', 'files', 'uploads'],
    aliases: ['filesystem', 'storage'],
  },

  // -------------------------------------------------------------------------
  // Security & Identity
  // -------------------------------------------------------------------------
  {
    id: 'primitive-auth',
    slug: 'auth',
    label: 'Authentication',
    packageName: 'rawnode-auth',
    group: 'security',
    order: 10,
    icon: 'tabler-shield-lock',
    badge: 'Enterprise',
    badgeTone: 'warning',
    description:
      'Guards, providers, credentials, tokens, remember-me flows, and authentication lifecycle.',
    keywords: ['auth', 'authentication', 'guards', 'users', 'login'],
    aliases: ['authentication'],
  },
  {
    id: 'primitive-access',
    slug: 'access',
    label: 'Access / RBAC',
    packageName: 'rawnode-access',
    group: 'security',
    order: 20,
    icon: 'tabler-lock-access',
    description:
      'Roles, permissions, policies, hierarchy, tenancy, auditing, and authorization middleware.',
    keywords: ['access', 'rbac', 'roles', 'permissions', 'authorization'],
    aliases: ['rbac', 'authorization'],
  },
  {
    id: 'primitive-session',
    slug: 'session',
    label: 'Session',
    packageName: 'rawnode-session',
    group: 'security',
    order: 30,
    icon: 'tabler-cookie',
    description:
      'Secure session storage, cookies, flash data, rotation, and lifecycle management.',
    keywords: ['session', 'cookie', 'flash', 'security'],
    aliases: ['sessions'],
  },
  {
    id: 'primitive-hash',
    slug: 'hash',
    label: 'Hash',
    packageName: 'rawnode-hash',
    group: 'security',
    order: 40,
    icon: 'tabler-hash',
    description:
      'Password hashing, verification, peppers, rehashing, and secure digest utilities.',
    keywords: ['hash', 'password', 'pepper', 'digest', 'security'],
    aliases: ['hashing'],
  },
  {
    id: 'primitive-jwt',
    slug: 'jwt',
    label: 'JWT',
    packageName: 'rawnode-jwt',
    group: 'security',
    order: 50,
    icon: 'tabler-key',
    description:
      'JSON Web Token signing, verification, claims, issuers, audiences, and key rotation.',
    keywords: ['jwt', 'token', 'claims', 'signing', 'verification'],
    aliases: ['tokens'],
  },
  {
    id: 'primitive-validator',
    slug: 'validator',
    label: 'Validator',
    packageName: 'rawnode-validator',
    group: 'security',
    order: 60,
    icon: 'tabler-shield-check',
    description:
      'Schema validation, sanitization, rule composition, adapters, and structured errors.',
    keywords: ['validator', 'validation', 'schema', 'sanitize', 'rules'],
    aliases: ['validation'],
  },

  // -------------------------------------------------------------------------
  // Realtime, Reactive & Presentation
  // -------------------------------------------------------------------------
  {
    id: 'primitive-events',
    slug: 'events',
    label: 'Events',
    packageName: 'rawnode-events',
    group: 'realtimeUi',
    order: 10,
    icon: 'tabler-bell-code',
    description:
      'Domain events, listeners, subscribers, wildcards, queues, and Redis event bridging.',
    keywords: ['events', 'listeners', 'subscribers', 'dispatch', 'pubsub'],
    aliases: ['event'],
  },
  {
    id: 'primitive-live',
    slug: 'live',
    label: 'Live',
    packageName: 'rawnode-live',
    group: 'realtimeUi',
    order: 20,
    icon: 'tabler-bolt',
    badge: 'Live',
    badgeTone: 'danger',
    description:
      'Server-backed interactive components, signed state, persistence, broadcast, and actions.',
    keywords: ['live', 'components', 'state', 'realtime', 'broadcast'],
    aliases: ['live-components'],
  },
  {
    id: 'primitive-reactive',
    slug: 'reactive',
    label: 'Reactive',
    packageName: 'rawnode-reactive',
    group: 'realtimeUi',
    order: 30,
    icon: 'tabler-atom',
    badge: 'Isomorphic',
    badgeTone: 'info',
    description:
      'Fine-grained reactive state, stores, directives, routing, persistent signals, hydration, and truly isomorphic frontend applications.',
    keywords: [
      'reactive',
      'reactivity',
      'signals',
      'state management',
      'store',
      'isomorphic',
      'frontend',
      'hydration',
      'router',
    ],
    aliases: [
      'reactivity',
      'state',
      'state-management',
      'frontend-reactive',
      'rawnode-reactivity',
    ],
  },
  {
    id: 'primitive-view',
    slug: 'view',
    label: 'View / RNV',
    packageName: 'rawnode-view',
    group: 'realtimeUi',
    order: 40,
    icon: 'tabler-template',
    description:
      'RNV templates, layouts, components, Markdown, docs rendering, security, and caching.',
    keywords: ['view', 'rnv', 'templates', 'markdown', 'layouts'],
    aliases: ['views', 'rnv'],
  },
  {
    id: 'primitive-editor',
    slug: 'editor',
    label: 'Editor',
    packageName: 'rawnode-editor',
    group: 'realtimeUi',
    order: 50,
    icon: 'tabler-edit',
    description:
      'Editor primitives, content transforms, integrations, and rich editing workflows.',
    keywords: ['editor', 'content', 'rich text', 'editing'],
    aliases: [],
  },

  // -------------------------------------------------------------------------
  // Developer Tooling & Operations
  // -------------------------------------------------------------------------
  {
    id: 'primitive-cli',
    slug: 'cli',
    label: 'CLI',
    packageName: 'rawnode-cli',
    group: 'tooling',
    order: 10,
    icon: 'tabler-terminal-2',
    description:
      'Command-line runtime, command registration, parsing, prompts, and automation.',
    keywords: ['cli', 'commands', 'terminal', 'automation'],
    aliases: ['command-line'],
  },
  {
    id: 'primitive-console',
    slug: 'console',
    label: 'Console',
    packageName: 'rawnode-console',
    group: 'tooling',
    order: 20,
    icon: 'tabler-device-desktop-code',
    description:
      'Artisan-like console kernel, generators, migrations, schedulers, and command tooling.',
    keywords: ['console', 'artisan', 'commands', 'generators'],
    aliases: [],
  },
  {
    id: 'primitive-colors',
    slug: 'colors',
    label: 'Colors',
    packageName: 'rawnode-colors',
    group: 'tooling',
    order: 30,
    icon: 'tabler-palette',
    description:
      'Terminal colors, semantic styles, gradients, formatting, and capability detection.',
    keywords: ['colors', 'terminal', 'ansi', 'formatting'],
    aliases: ['colour'],
  },
  {
    id: 'primitive-logger',
    slug: 'logger',
    label: 'Logger',
    packageName: 'rawnode-logger',
    group: 'tooling',
    order: 40,
    icon: 'tabler-file-description',
    description:
      'Structured logs, channels, context, redaction, rotation, metrics, and production transports.',
    keywords: ['logger', 'logging', 'structured logs', 'redaction'],
    aliases: ['logging'],
  },
  {
    id: 'primitive-test',
    slug: 'test',
    label: 'Test',
    packageName: 'rawnode-test',
    group: 'tooling',
    order: 50,
    icon: 'tabler-test-pipe',
    description:
      'Test runner, assertions, HTTP testing, mocks, fixtures, and performance validation.',
    keywords: ['test', 'testing', 'assertions', 'mocks', 'fixtures'],
    aliases: ['testing'],
  },
  {
    id: 'primitive-faker',
    slug: 'faker',
    label: 'Faker',
    packageName: 'rawnode-faker',
    group: 'tooling',
    order: 60,
    icon: 'tabler-wand',
    description:
      'Deterministic and secure synthetic data, uniqueness, streaming, and observability.',
    keywords: ['faker', 'fixtures', 'synthetic data', 'seed'],
    aliases: ['fixtures'],
  },
  {
    id: 'primitive-pm',
    slug: 'pm',
    label: 'Process Manager',
    packageName: 'rawnode-pm',
    group: 'tooling',
    order: 70,
    icon: 'tabler-server-cog',
    description:
      'Process supervision, clustering, graceful restarts, health, and deployment operations.',
    keywords: ['pm', 'process manager', 'cluster', 'restart', 'deployment'],
    aliases: ['process-manager'],
  },

  // -------------------------------------------------------------------------
  // Communications & Commerce
  // -------------------------------------------------------------------------
  {
    id: 'primitive-mail',
    slug: 'mail',
    label: 'Mail',
    packageName: 'rawnode-mail',
    group: 'business',
    order: 10,
    icon: 'tabler-mail',
    description:
      'Provider-neutral email, queues, templates, attachments, webhooks, health, and metrics.',
    keywords: ['mail', 'email', 'mailgun', 'smtp', 'queue'],
    aliases: ['email'],
  },
  {
    id: 'primitive-phone',
    slug: 'phone',
    label: 'Phone',
    packageName: 'rawnode-phone',
    group: 'business',
    order: 20,
    icon: 'tabler-phone',
    description:
      'Phone parsing, normalization, validation, formatting, and telephony utilities.',
    keywords: ['phone', 'telephone', 'mobile', 'validation'],
    aliases: ['telephone'],
  },
  {
    id: 'primitive-payment',
    slug: 'payment',
    label: 'Payment',
    packageName: 'rawnode-payment',
    group: 'business',
    order: 30,
    icon: 'tabler-credit-card',
    description:
      'Provider-neutral payments, idempotency, webhooks, ledgers, retries, and diagnostics.',
    keywords: ['payment', 'commerce', 'transactions', 'webhooks', 'idempotency'],
    aliases: ['payments'],
  },
]);

export const RAWNODE_PRIMITIVE_SLUGS = deepFreeze(
  RAWNODE_PRIMITIVE_MODULES.map((module) => module.slug),
);

const EXPECTED_SLUGS = [
  'access',
  'unified',
  'auth',
  'bson',
  'cache',
  'cli',
  'colors',
  'config',
  'console',
  'dotenv',
  'editor',
  'events',
  'faker',
  'fs',
  'hash',
  'http-server',
  'jwt',
  'live',
  'logger',
  'mail',
  'mime',
  'payment',
  'phone',
  'pm',
  'rawmongo',
  'reactive',
  'redis',
  'session',
  'tcp',
  'test',
  'udp',
  'validator',
  'view',
  'ws',
  'native',
  'foundation',
  'http',
].sort();

function normalizeLookup(value) {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/^rawnode-/, '')
    .replace(/[_\s]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function validatePrimitiveCatalog() {
  const ids = new Set();
  const slugs = new Set();
  const packages = new Set();
  const aliases = new Map();
  const errors = [];

  for (const [index, module] of RAWNODE_PRIMITIVE_MODULES.entries()) {
    const location = `RAWMODULES[${index}]`;

    if (!module.id) errors.push(`${location} is missing id.`);
    if (!module.slug) errors.push(`${location} is missing slug.`);
    if (!module.label) errors.push(`${location} is missing label.`);
    if (!module.packageName) errors.push(`${location} is missing packageName.`);
    if (!RAWMODULE_GROUP_EXISTS(module.group)) {
      errors.push(`${location} uses unknown group '${module.group}'.`);
    }

    if (ids.has(module.id)) errors.push(`${location} duplicates id '${module.id}'.`);
    if (slugs.has(module.slug)) errors.push(`${location} duplicates slug '${module.slug}'.`);
    if (packages.has(module.packageName)) {
      errors.push(`${location} duplicates package '${module.packageName}'.`);
    }

    ids.add(module.id);
    slugs.add(module.slug);
    packages.add(module.packageName);

    const lookups = [
      module.slug,
      module.label,
      module.packageName,
      ...(module.aliases || []),
    ];

    for (const candidate of lookups) {
      const key = normalizeLookup(candidate);
      if (!key) continue;
      const existing = aliases.get(key);
      if (existing && existing !== module.slug) {
        errors.push(
          `${location} alias '${candidate}' conflicts with '${existing}'.`,
        );
      } else {
        aliases.set(key, module.slug);
      }
    }
  }

  const actual = [...slugs].sort();
  if (JSON.stringify(actual) !== JSON.stringify(EXPECTED_SLUGS)) {
    const missing = EXPECTED_SLUGS.filter((slug) => !slugs.has(slug));
    const unexpected = actual.filter((slug) => !EXPECTED_SLUGS.includes(slug));
    if (missing.length) errors.push(`Missing primitive modules: ${missing.join(', ')}.`);
    if (unexpected.length) errors.push(`Unexpected primitive modules: ${unexpected.join(', ')}.`);
  }

  if (RAWMODULE_PRIMITIVE_COUNT() !== 37) {
    errors.push(
      `Expected 37 primitive modules, received ${RAWMODULE_PRIMITIVE_COUNT()}.`,
    );
  }

  if (errors.length) {
    const error = new Error(
      `Invalid RawNode primitive-module catalogue:\n- ${errors.join('\n- ')}`,
    );
    error.code = 'RAWNODE_PRIMITIVE_CATALOG_INVALID';
    error.details = errors;
    throw error;
  }

  return aliases;
}

function RAWMODULE_GROUP_EXISTS(key) {
  return Object.prototype.hasOwnProperty.call(RAWNODE_PRIMITIVE_GROUPS, key);
}

function RAWMODULE_PRIMITIVE_COUNT() {
  return RAWNODE_PRIMITIVE_MODULES.length;
}

const LOOKUP = validatePrimitiveCatalog();

export function rawNodePrimitiveModule(value) {
  const key = normalizeLookup(value);
  const slug = LOOKUP.get(key) || key;
  return RAWNODE_PRIMITIVE_MODULES.find((module) => module.slug === slug) || null;
}

export function rawNodePrimitiveModulesByGroup(group) {
  return RAWNODE_PRIMITIVE_MODULES
    .filter((module) => module.group === group)
    .slice()
    .sort((a, b) => a.order - b.order || a.label.localeCompare(b.label));
}

export default RAWNODE_PRIMITIVE_MODULES;
