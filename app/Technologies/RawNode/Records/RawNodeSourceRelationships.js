'use strict';

const DOCS_VERSION = '1.x';
const DOCS_BASE_PATH = `/docs/${DOCS_VERSION}`;

/**
 * Source entrypoints verified against the application package import map used
 * for the current First Principle Lab implementation baseline.
 *
 * A missing mapping is not guessed. It remains explicitly unreconciled until
 * the canonical package entrypoint and repository path are approved together.
 */
export const RAWNODE_PRIMITIVE_SOURCE_ENTRYPOINTS = deepFreeze({
  foundation: { entrypoint: 'src/foundation/index.js', root: 'src/foundation', authority: 'package.json#imports:#foundation' },
  unified: { entrypoint: 'src/unified/index.js', root: 'src/unified', authority: 'package.json#imports:#unified' },
  config: { entrypoint: 'src/config/index.js', root: 'src/config', authority: 'package.json#imports:#config' },
  dotenv: { entrypoint: 'src/dotenv/index.js', root: 'src/dotenv', authority: 'package.json#imports:#dotenv' },
  http: { entrypoint: 'src/http/src/index.js', root: 'src/http', authority: 'package.json#imports:#http' },
  'http-server': { entrypoint: 'src/http/src/index.js', root: 'src/http', authority: 'package.json#imports:#http-server' },
  ws: { entrypoint: 'src/ws/index.js', root: 'src/ws', authority: 'package.json#imports:#ws' },
  tcp: { entrypoint: 'src/tcp/index.js', root: 'src/tcp', authority: 'package.json#imports:#tcp' },
  udp: { entrypoint: 'src/udp/index.js', root: 'src/udp', authority: 'package.json#imports:#udp' },
  mime: { entrypoint: 'src/mime/index.js', root: 'src/mime', authority: 'package.json#imports:#mime' },
  rawmongo: { entrypoint: 'src/rawmongo/index.js', root: 'src/rawmongo', authority: 'package.json#imports:#rawmongo' },
  bson: { entrypoint: 'src/bson/index.js', root: 'src/bson', authority: 'package.json#imports:#bson' },
  redis: { entrypoint: 'src/redis/index.js', root: 'src/redis', authority: 'package.json#imports:#redis' },
  cache: { entrypoint: 'src/cache/index.js', root: 'src/cache', authority: 'package.json#imports:#cache' },
  fs: { entrypoint: 'src/fs/src/fs/index.js', root: 'src/fs', authority: 'package.json#imports:#fs' },
  auth: { entrypoint: 'src/auth/index.js', root: 'src/auth', authority: 'package.json#imports:#auth' },
  access: { entrypoint: 'src/access/src/access/index.js', root: 'src/access', authority: 'package.json#imports:#access' },
  session: { entrypoint: 'src/session/src/session/index.js', root: 'src/session', authority: 'package.json#imports:#session' },
  hash: { entrypoint: 'src/hash/index.js', root: 'src/hash', authority: 'package.json#imports:#hash' },
  jwt: { entrypoint: 'src/jwt/index.js', root: 'src/jwt', authority: 'package.json#imports:#jwt' },
  validator: { entrypoint: 'src/validator/index.js', root: 'src/validator', authority: 'package.json#imports:#validator' },
  events: { entrypoint: 'src/events/index.js', root: 'src/events', authority: 'package.json#imports:#events' },
  live: { entrypoint: 'src/live/src/index.js', root: 'src/live', authority: 'package.json#imports:#live' },
  view: { entrypoint: 'src/view/index.js', root: 'src/view', authority: 'package.json#imports:#view' },
  editor: { entrypoint: 'src/editor/src/editor/index.js', root: 'src/editor', authority: 'package.json#imports:#editor' },
  console: { entrypoint: 'src/console/index.js', root: 'src/console', authority: 'package.json#imports:#console' },
  colors: { entrypoint: 'src/colors/index.js', root: 'src/colors', authority: 'package.json#imports:#colors' },
  logger: { entrypoint: 'src/logger/index.js', root: 'src/logger', authority: 'package.json#imports:#logger' },
  test: { entrypoint: 'src/test/index.mjs', root: 'src/test', authority: 'package.json#imports:#test' },
  faker: { entrypoint: 'src/faker/index.js', root: 'src/faker', authority: 'package.json#imports:#faker' },
  pm: { entrypoint: 'src/pm/src/index.js', root: 'src/pm', authority: 'package.json#imports:#pm' },
  mail: { entrypoint: 'src/mail/index.js', root: 'src/mail', authority: 'package.json#imports:#mail' },
  phone: { entrypoint: 'src/phone/index.mjs', root: 'src/phone', authority: 'package.json#imports:#phone' },
  payment: { entrypoint: 'src/payment/index.mjs', root: 'src/payment', authority: 'package.json#imports:#payment' },
});

export const RAWNODE_UNRECONCILED_SOURCE_CANDIDATES = deepFreeze({
  native: ['src/native', 'src/modules/native'],
  reactive: ['resources/assets/js/reactive', 'src/reactive'],
  cli: ['src/cli', 'src/console'],
});

/**
 * Primitive membership in the public capability map. These are composition
 * relationships, not dependency claims.
 */
export const RAWNODE_CAPABILITY_PRIMITIVE_MEMBERSHIP = deepFreeze({
  'application-platform': ['foundation', 'config', 'http', 'view', 'live', 'reactive'],
  'multiprotocol-networking': ['http-server', 'ws', 'tcp', 'udp', 'unified', 'mime'],
  'data-and-state': ['rawmongo', 'bson', 'redis', 'cache', 'fs', 'session', 'events'],
  'identity-and-security': ['auth', 'access', 'session', 'jwt', 'hash', 'validator'],
  'operations-and-delivery': ['cli', 'console', 'logger', 'pm', 'test', 'faker'],
  'distributed-systems': ['events', 'redis', 'ws', 'tcp', 'udp', 'unified'],
});

export function rawNodePrimitiveRelationship(module) {
  const slug = String(module?.slug || '').trim();
  if (!slug) throw new TypeError('RawNode primitive relationship requires a module slug.');

  const source = RAWNODE_PRIMITIVE_SOURCE_ENTRYPOINTS[slug] || null;
  const candidates = RAWNODE_UNRECONCILED_SOURCE_CANDIDATES[slug] || [];
  const capabilityAreaIds = Object.entries(RAWNODE_CAPABILITY_PRIMITIVE_MEMBERSHIP)
    .filter(([, slugs]) => slugs.includes(slug))
    .map(([id]) => id);

  return deepFreeze({
    package: {
      name: String(module.packageName || ''),
      status: 'canonical-catalogue',
      authority: 'config/docs/menus/primitives/catalog.js',
    },
    documentation: {
      path: `${DOCS_BASE_PATH}/${slug}`,
      href: null,
      version: DOCS_VERSION,
      status: 'catalogue-path-verified-public-url-unreconciled',
      completeness: 'not-inferred',
      authority: 'config/docs/menus/primitives/index.js',
    },
    source: source
      ? {
          status: 'verified-package-entrypoint',
          entrypoint: source.entrypoint,
          root: source.root,
          candidates: [],
          authority: source.authority,
        }
      : {
          status: 'unreconciled',
          entrypoint: null,
          root: null,
          candidates: [...candidates],
          authority: 'public source relationship pending canonical reconciliation',
        },
    capabilityAreaIds,
  });
}

export function deepFreeze(value, seen = new WeakSet()) {
  if (!value || typeof value !== 'object' || seen.has(value)) return value;
  seen.add(value);
  for (const child of Object.values(value)) deepFreeze(child, seen);
  return Object.freeze(value);
}

export default RAWNODE_PRIMITIVE_SOURCE_ENTRYPOINTS;
