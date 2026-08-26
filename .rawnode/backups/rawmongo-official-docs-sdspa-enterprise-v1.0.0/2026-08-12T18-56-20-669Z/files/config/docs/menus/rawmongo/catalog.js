
'use strict';

// config/docs/menus/rawmongo/catalog.js

import { deepFreeze } from '../menu-utils.js';

/**
 * Canonical RawMongo primitive/submodule catalog.
 *
 * This is deliberately separate from the sidebar tree so the same metadata can
 * power the RawMongo landing page, documentation search, sitemaps, cards,
 * breadcrumbs, and future generated routes without duplicating names/slugs.
 */
export const RAWMONGO_SUBMODULES = deepFreeze([
  {
    id: 'rawmongo-admin',
    slug: 'admin',
    label: 'Admin',
    group: 'advanced',
    icon: 'tabler-user-shield',
    badge: 'Enterprise',
    badgeTone: 'danger',
    description: 'Administrative commands, diagnostics, topology inspection, and operational controls.',
    keywords: ['admin', 'commands', 'diagnostics', 'operations', 'server status'],
  },
  {
    id: 'rawmongo-auth',
    slug: 'auth',
    label: 'Auth',
    group: 'advanced',
    icon: 'tabler-shield-lock',
    description: 'Driver authentication primitives, credentials, and secure connection behavior.',
    keywords: ['auth', 'authentication', 'credentials', 'scram', 'security'],
    aliases: ['authh'],
  },
  {
    id: 'rawmongo-builder',
    slug: 'builder',
    label: 'Builder',
    group: 'data-modeling',
    icon: 'tabler-filter-code',
    description: 'Fluent query construction, filtering, sorting, projection, and aggregation.',
    keywords: ['builder', 'query builder', 'where', 'filter', 'aggregate'],
  },
  {
    id: 'rawmongo-change-stream',
    slug: 'change-stream',
    label: 'Change Stream',
    group: 'advanced',
    icon: 'tabler-broadcast',
    description: 'Realtime database change notifications, resumability, and stream lifecycle.',
    keywords: ['change stream', 'realtime', 'watch', 'resume token', 'events'],
    aliases: ['change-streams', 'changestream'],
  },
  {
    id: 'rawmongo-collection',
    slug: 'collection',
    label: 'Collection',
    group: 'core-driver',
    icon: 'tabler-database',
    description: 'Collection-level CRUD, indexes, aggregation, bulk writes, and validation.',
    keywords: ['collection', 'crud', 'indexes', 'aggregate', 'bulk write'],
  },
  {
    id: 'rawmongo-cursor',
    slug: 'cursor',
    label: 'Cursor',
    group: 'core-driver',
    icon: 'tabler-pointer',
    description: 'Streaming query results, iteration, batching, limits, and cursor lifecycle.',
    keywords: ['cursor', 'stream', 'iterator', 'batch', 'pagination'],
  },
  {
    id: 'rawmongo-db',
    slug: 'db',
    label: 'Db',
    group: 'core-driver',
    icon: 'tabler-database-cog',
    description: 'Database context, command routing, collections, sessions, and transactions.',
    keywords: ['db', 'database', 'command', 'collection', 'transaction'],
    aliases: ['database'],
  },
  {
    id: 'rawmongo-gridfs',
    slug: 'gridfs',
    label: 'GridFS',
    group: 'advanced',
    icon: 'tabler-files',
    description: 'Large-file storage, upload/download streams, metadata, and bucket operations.',
    keywords: ['gridfs', 'files', 'bucket', 'upload', 'download', 'stream'],
  },
  {
    id: 'rawmongo-migrator',
    slug: 'migrator',
    label: 'Migrator',
    group: 'advanced',
    icon: 'tabler-database-export',
    description: 'Schema migrations, migration state, execution ordering, and rollback workflows.',
    keywords: ['migrator', 'migration', 'rollback', 'schema', 'database'],
  },
  {
    id: 'rawmongo-model',
    slug: 'model',
    label: 'Model',
    group: 'data-modeling',
    icon: 'tabler-cube',
    badge: 'ORM',
    badgeTone: 'success',
    description: 'RawMongo ORM models, casting, hooks, persistence, serialization, and relationships.',
    keywords: ['model', 'orm', 'document', 'hooks', 'casting', 'relationships'],
  },
  {
    id: 'rawmongo-mongo',
    slug: 'mongo',
    label: 'Mongo',
    group: 'core-driver',
    icon: 'tabler-leaf',
    description: 'The high-level RawMongo facade for connections, databases, commands, and helpers.',
    keywords: ['mongo', 'facade', 'connection', 'database', 'command'],
  },
  {
    id: 'rawmongo-mongo-client',
    slug: 'mongo-client',
    label: 'MongoClient',
    group: 'core-driver',
    icon: 'tabler-plug-connected',
    description: 'Connection lifecycle, pooling, command execution, sessions, and client diagnostics.',
    keywords: ['mongoclient', 'client', 'connection', 'pool', 'execute command'],
    aliases: ['mongoclient', 'mongo_client', 'MongoClient'],
  },
  {
    id: 'rawmongo-pool',
    slug: 'pool',
    label: 'Pool',
    group: 'core-driver',
    icon: 'tabler-stack-2',
    description: 'Connection pooling, acquisition, release, health, limits, and backpressure.',
    keywords: ['pool', 'connection pool', 'backpressure', 'health', 'acquire'],
  },
  {
    id: 'rawmongo-protocol',
    slug: 'protocol',
    label: 'Protocol',
    group: 'core-driver',
    icon: 'tabler-binary',
    description: 'MongoDB wire protocol messages, encoding, decoding, transport, and command frames.',
    keywords: ['protocol', 'wire protocol', 'op_msg', 'bson', 'transport'],
  },
  {
    id: 'rawmongo-schema',
    slug: 'schema',
    label: 'Schema',
    group: 'data-modeling',
    icon: 'tabler-schema',
    description: 'Schema definitions, collection changes, indexes, and migration-oriented blueprints.',
    keywords: ['schema', 'blueprint', 'indexes', 'collection', 'migration'],
  },
  {
    id: 'rawmongo-session',
    slug: 'session',
    label: 'Session',
    group: 'advanced',
    icon: 'tabler-arrows-exchange',
    description: 'Client sessions, transactions, causal consistency, and lifecycle management.',
    keywords: ['session', 'transaction', 'causal consistency', 'commit', 'abort'],
  },
  {
    id: 'rawmongo-validator',
    slug: 'validator',
    label: 'Validator',
    group: 'data-modeling',
    icon: 'tabler-checkup-list',
    description: 'Document validation, rules, errors, normalization, and reusable validation contracts.',
    keywords: ['validator', 'validation', 'rules', 'errors', 'schema'],
  },
]);

export const RAWMONGO_GROUPS = deepFreeze([
  {
    id: 'rawmongo-core-driver',
    key: 'core-driver',
    label: 'Core Driver',
    description: 'Connection, database, collection, cursor, pooling, and wire-protocol primitives.',
  },
  {
    id: 'rawmongo-data-modeling',
    key: 'data-modeling',
    label: 'Data Modeling & ORM',
    description: 'Models, builders, schemas, and validation.',
  },
  {
    id: 'rawmongo-advanced',
    key: 'advanced',
    label: 'Advanced & Operations',
    description: 'Administration, authentication, sessions, streams, files, and migrations.',
  },
]);

const EXPECTED_SUBMODULE_SLUGS = deepFreeze([
  'admin',
  'auth',
  'builder',
  'change-stream',
  'collection',
  'cursor',
  'db',
  'gridfs',
  'migrator',
  'model',
  'mongo',
  'mongo-client',
  'pool',
  'protocol',
  'schema',
  'session',
  'validator',
]);

export function validateRawMongoCatalog(items = RAWMONGO_SUBMODULES) {
  const errors = [];
  const ids = new Set();
  const slugs = new Set();
  const groups = new Set(RAWMONGO_GROUPS.map((group) => group.key));

  if (!Array.isArray(items)) {
    throw new TypeError('RawMongo submodule catalog must be an array.');
  }

  for (const [index, item] of items.entries()) {
    const location = `RAWMONGO_SUBMODULES[${index}]`;

    if (!item || typeof item !== 'object') {
      errors.push(`${location} must be an object.`);
      continue;
    }

    if (!item.id) errors.push(`${location} is missing id.`);
    if (!item.slug) errors.push(`${location} is missing slug.`);
    if (!item.label) errors.push(`${location} is missing label.`);
    if (!groups.has(item.group)) {
      errors.push(`${location} uses unknown group '${item.group}'.`);
    }

    if (item.id && ids.has(item.id)) errors.push(`${location} duplicates id '${item.id}'.`);
    if (item.slug && slugs.has(item.slug)) errors.push(`${location} duplicates slug '${item.slug}'.`);

    if (item.id) ids.add(item.id);
    if (item.slug) slugs.add(item.slug);
  }

  for (const slug of EXPECTED_SUBMODULE_SLUGS) {
    if (!slugs.has(slug)) errors.push(`Missing canonical RawMongo submodule '${slug}'.`);
  }

  for (const slug of slugs) {
    if (!EXPECTED_SUBMODULE_SLUGS.includes(slug)) {
      errors.push(`Unexpected RawMongo submodule '${slug}'.`);
    }
  }

  if (errors.length > 0) {
    const error = new Error(`Invalid RawMongo submodule catalog:\n- ${errors.join('\n- ')}`);
    error.code = 'RAWMONGO_CATALOG_INVALID';
    error.details = errors;
    throw error;
  }

  return true;
}

export function rawMongoSubmodule(slugOrAlias) {
  const normalized = String(slugOrAlias || '').trim().toLowerCase();
  if (!normalized) return null;

  return RAWMONGO_SUBMODULES.find((item) => {
    if (item.slug === normalized) return true;
    if (String(item.id || '').toLowerCase() === normalized) return true;

    return (item.aliases || []).some(
      (alias) => String(alias).trim().toLowerCase() === normalized,
    );
  }) || null;
}

validateRawMongoCatalog();

export default RAWMONGO_SUBMODULES;
