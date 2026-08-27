'use strict';

import {
  RAWNODE_PRIMITIVE_GROUPS,
  RAWNODE_PRIMITIVE_MODULES,
} from '#configs/docs/menus/primitives/catalog.js';
import { rawNodePrimitiveRelationship } from './Records/RawNodeSourceRelationships.js';

const EXPECTED_CANONICAL_PRIMITIVE_COUNT = 37;

/**
 * Public, read-only projection of RawNode's canonical primitive catalogue.
 *
 * The documentation catalogue remains the single source of truth. This adapter
 * validates that source at application boot and exposes only the fields needed
 * by the First Principle Lab public technology experience.
 */
export const RAWNODE_PUBLIC_PRIMITIVE_FAMILIES = createPrimitiveFamilies();

export const RAWNODE_PUBLIC_PRIMITIVE_COUNT = RAWNODE_PUBLIC_PRIMITIVE_FAMILIES
  .reduce((total, family) => total + family.modules.length, 0);

export const RAWNODE_PUBLIC_FAMILY_COUNT = RAWNODE_PUBLIC_PRIMITIVE_FAMILIES.length;

export const RAWNODE_PUBLIC_PLATFORM_SYSTEMS = deepFreeze([
  {
    id: 'routing-fabric',
    label: 'Protocol routing fabric',
    description:
      'A shared route lifecycle for HTTP, WebSocket, TCP, and UDP application contracts.',
  },
  {
    id: 'sdspa-runtime',
    label: 'SDSPA application runtime',
    description:
      'Server-authoritative navigation, persistent layouts, transactional DOM commits, and page lifecycle ownership.',
  },
  {
    id: 'security-control-plane',
    label: 'Security control plane',
    description:
      'Capability posture, policy evaluation, admission, risk, audit, incidents, tenancy, and deployment evidence.',
  },
  {
    id: 'microservice-fabric',
    label: 'Microservice fabric',
    description:
      'Versioned contracts, discovery, resilience, durable workflows, transport policy, and operational topology.',
  },
  {
    id: 'developer-studios',
    label: 'Developer studios and diagnostics',
    description:
      'Read-only inspectors, source validators, manifests, doctors, benchmarks, and production-readiness tooling.',
  },
]);

export const RAWNODE_PUBLIC_CAPABILITY_AREAS = deepFreeze([
  {
    id: 'application-platform',
    label: 'Application platform',
    statement:
      'Lifecycle, dependency injection, configuration, routing, controllers, server-rendered views, navigation, and browser interaction compose into one application model.',
    composition: ['Foundation', 'Config', 'HTTP', 'View / RNV', 'SDSPA', 'Live', 'Reactive'],
  },
  {
    id: 'multiprotocol-networking',
    label: 'Multiprotocol networking',
    statement:
      'HTTP, WebSocket, TCP, and UDP can be operated independently or composed through RawNode Unified on one numeric port.',
    composition: ['HTTP Server', 'WebSocket', 'TCP', 'UDP', 'Unified', 'MIME'],
  },
  {
    id: 'data-and-state',
    label: 'Data and state',
    statement:
      'MongoDB wire-protocol access, BSON, Redis, caching, sessions, files, and event-driven coordination remain explicit and composable.',
    composition: ['RawMongo', 'BSON', 'Redis', 'Cache', 'Filesystem', 'Session', 'Events'],
  },
  {
    id: 'identity-and-security',
    label: 'Identity and security',
    statement:
      'Authentication, authorization, sessions, tokens, hashing, validation, and a wider security control plane form layered trust boundaries.',
    composition: ['Authentication', 'Access / RBAC', 'Session', 'JWT', 'Hash', 'Validator', 'Security'],
  },
  {
    id: 'operations-and-delivery',
    label: 'Operations and delivery',
    statement:
      'Console commands, logging, process supervision, health, metrics, diagnostics, testing, and release evidence support the operating lifecycle.',
    composition: ['CLI', 'Console', 'Logger', 'Process Manager', 'Test', 'Monitor', 'Security'],
  },
  {
    id: 'distributed-systems',
    label: 'Distributed systems',
    statement:
      'Events, Redis transports, multiprotocol communication, and the Microservice fabric provide explicit contracts for distributed execution.',
    composition: ['Events', 'Redis', 'WebSocket', 'TCP', 'UDP', 'Microservice'],
  },
]);

export const RAWNODE_PUBLIC_MATURITY_STATES = deepFreeze([
  {
    id: 'research',
    label: 'Research',
    meaning: 'The problem and candidate direction are being investigated; no release claim is implied.',
  },
  {
    id: 'experimental',
    label: 'Experimental',
    meaning: 'Source exists for controlled evaluation, but contracts, compatibility, or evidence may still change.',
  },
  {
    id: 'preview',
    label: 'Preview',
    meaning: 'The capability is usable for evaluation with explicit scope and known constraints.',
  },
  {
    id: 'release-candidate',
    label: 'Release Candidate',
    meaning: 'The intended release contract is frozen pending final verification and operational evidence.',
  },
  {
    id: 'production-validated',
    label: 'Production Validated',
    meaning: 'A specific version and capability have documented production evidence in a declared environment.',
  },
  {
    id: 'stable',
    label: 'Stable',
    meaning: 'The public contract is supported under a documented compatibility and maintenance policy.',
  },
  {
    id: 'deprecated',
    label: 'Deprecated',
    meaning: 'The capability remains available temporarily while migration guidance and replacement are provided.',
  },
  {
    id: 'superseded',
    label: 'Superseded',
    meaning: 'A newer contract replaces the capability while prior evidence and release history remain accessible.',
  },
]);

export const RAWNODE_PUBLIC_CATALOGUE = deepFreeze({
  technology: 'RawNode',
  status: 'Current flagship technology',
  primitiveCount: RAWNODE_PUBLIC_PRIMITIVE_COUNT,
  familyCount: RAWNODE_PUBLIC_FAMILY_COUNT,
  catalogueSource: 'config/docs/menus/primitives/catalog.js',
  catalogueAuthority: 'Canonical RawNode primitive catalogue',
  families: RAWNODE_PUBLIC_PRIMITIVE_FAMILIES,
  platformSystems: RAWNODE_PUBLIC_PLATFORM_SYSTEMS,
  capabilityAreas: RAWNODE_PUBLIC_CAPABILITY_AREAS,
  maturityStates: RAWNODE_PUBLIC_MATURITY_STATES,
});

function createPrimitiveFamilies() {
  const groupEntries = Object.entries(RAWNODE_PRIMITIVE_GROUPS || {})
    .sort(([, left], [, right]) => (
      Number(left?.order || 0) - Number(right?.order || 0)
      || String(left?.label || '').localeCompare(String(right?.label || ''))
    ));

  const seenSlugs = new Set();
  const seenPackages = new Set();
  const families = [];

  for (const [group, definition] of groupEntries) {
    const modules = RAWNODE_PRIMITIVE_MODULES
      .filter((module) => module.group === group)
      .slice()
      .sort((left, right) => (
        Number(left.order || 0) - Number(right.order || 0)
        || String(left.label || '').localeCompare(String(right.label || ''))
      ))
      .map((module) => {
        const slug = String(module.slug || '').trim();
        const packageName = String(module.packageName || '').trim();
        if (!slug || !packageName) {
          throw catalogueError('A primitive is missing its slug or package name.', { module });
        }
        if (seenSlugs.has(slug)) {
          throw catalogueError(`Duplicate primitive slug '${slug}'.`, { slug });
        }
        if (seenPackages.has(packageName)) {
          throw catalogueError(`Duplicate primitive package '${packageName}'.`, { packageName });
        }
        seenSlugs.add(slug);
        seenPackages.add(packageName);

        const relationship = rawNodePrimitiveRelationship(module);

        return deepFreeze({
          id: String(module.id || `primitive-${slug}`),
          slug,
          label: String(module.label || slug),
          packageName,
          description: String(module.description || ''),
          badge: module.badge ? String(module.badge) : null,
          badgeTone: module.badgeTone ? String(module.badgeTone) : null,
          aliases: Object.freeze([...(module.aliases || [])].map(String)),
          keywords: Object.freeze([...(module.keywords || [])].map(String)),
          recordPath: `/technologies/rawnode/primitives/${slug}`,
          package: relationship.package,
          documentation: relationship.documentation,
          source: relationship.source,
          capabilityAreaIds: Object.freeze([...relationship.capabilityAreaIds]),
        });
      });

    if (!modules.length) {
      throw catalogueError(`Primitive family '${group}' contains no modules.`, { group });
    }

    families.push(deepFreeze({
      id: String(definition?.id || `primitive-family-${group}`),
      slug: String(group),
      label: String(definition?.label || group),
      description: String(definition?.description || ''),
      count: modules.length,
      modules: Object.freeze(modules),
    }));
  }

  const sourceCount = Array.isArray(RAWNODE_PRIMITIVE_MODULES)
    ? RAWNODE_PRIMITIVE_MODULES.length
    : 0;
  const projectedCount = families.reduce((total, family) => total + family.modules.length, 0);

  if (sourceCount !== EXPECTED_CANONICAL_PRIMITIVE_COUNT || projectedCount !== sourceCount) {
    throw catalogueError(
      `Expected ${EXPECTED_CANONICAL_PRIMITIVE_COUNT} canonical primitives, received ${sourceCount}.`,
      { expected: EXPECTED_CANONICAL_PRIMITIVE_COUNT, sourceCount, projectedCount },
    );
  }

  return deepFreeze(families);
}

function catalogueError(message, details = {}) {
  const error = new Error(message);
  error.name = 'RawNodePublicCatalogueError';
  error.code = 'RAWNODE_PUBLIC_CATALOGUE_INVALID';
  error.details = Object.freeze({ ...details });
  return error;
}

function deepFreeze(value, seen = new WeakSet()) {
  if (!value || typeof value !== 'object' || seen.has(value)) return value;
  seen.add(value);
  for (const child of Object.values(value)) deepFreeze(child, seen);
  return Object.freeze(value);
}

export default RAWNODE_PUBLIC_CATALOGUE;
