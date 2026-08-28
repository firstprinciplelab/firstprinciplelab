'use strict';

import { performance } from 'node:perf_hooks';

const FALLBACK_COLLECTIONS = Object.freeze([
  'fpl_people',
  'fpl_accounts',
  'fpl_organizations',
  'fpl_memberships',
  'fpl_sessions',
  'fpl_governance_exceptions',
  'fpl_institutional_audit',
  'fpl_institutional_outbox',
  'fpl_publication_projections',
  'workflow_definitions',
  'workflow_instances',
  'workflow_transitions',
  'workflow_tasks',
  'workflow_reviews',
  'workflow_decisions',
  'workflow_approvals',
  'workflow_audit',
  'workflow_outbox',
]);

async function listCollectionNames(database) {
  if (!database) return null;

  if (typeof database.listCollections === 'function') {
    const cursor = database.listCollections({}, { nameOnly: true });
    const rows = typeof cursor?.toArray === 'function' ? await cursor.toArray() : await cursor;
    return rows.map((row) => String(row.name || row));
  }

  if (typeof database.collections === 'function') {
    const rows = await database.collections();
    return rows.map((row) => String(row.collectionName || row.name || row));
  }

  return null;
}

async function indexesFor(database, name) {
  if (!database || typeof database.collection !== 'function') return null;
  const collection = database.collection(name);

  if (typeof collection.indexes === 'function') {
    try {
      return await collection.indexes();
    } catch {
      return null;
    }
  }

  if (typeof collection.listIndexes === 'function') {
    try {
      const cursor = collection.listIndexes();
      return typeof cursor?.toArray === 'function' ? cursor.toArray() : cursor;
    } catch {
      return null;
    }
  }

  return null;
}

export default class MigrationProbe {
  constructor({ expectedCollections = [] } = {}) {
    this.expectedCollections = expectedCollections.length
      ? [...expectedCollections]
      : [...FALLBACK_COLLECTIONS];
  }

  async run({ report, services }) {
    const started = performance.now();
    const database = services?.database?.service;

    if (!database) {
      return report.blocked(
        'persistence.migrations',
        'RawMongo collections and indexes',
        'The RawMongo database binding is unavailable.',
        null,
        true,
        Math.round((performance.now() - started) * 100) / 100,
      );
    }

    const names = await listCollectionNames(database);
    if (!names) {
      return report.blocked(
        'persistence.migrations',
        'RawMongo collections and indexes',
        'The database binding does not expose collection discovery.',
        { databaseType: database?.constructor?.name || typeof database },
        true,
        Math.round((performance.now() - started) * 100) / 100,
      );
    }

    const missing = this.expectedCollections.filter((name) => !names.includes(name));
    const indexEvidence = {};

    for (const name of this.expectedCollections.filter((value) => names.includes(value))) {
      const indexes = await indexesFor(database, name);
      indexEvidence[name] = indexes
        ? indexes.map((index) => index.name || index.key || index)
        : null;
    }

    const durationMs = Math.round((performance.now() - started) * 100) / 100;

    if (missing.length) {
      return report.fail(
        'persistence.migrations',
        'RawMongo collections and indexes',
        'Required institutional collections are missing. Run the identity and workflow migrations.',
        { expected: this.expectedCollections, present: names, missing, indexes: indexEvidence },
        true,
        durationMs,
      );
    }

    return report.pass(
      'persistence.migrations',
      'RawMongo collections and indexes',
      'Required institutional collections are present.',
      { expected: this.expectedCollections, indexes: indexEvidence },
      true,
      durationMs,
    );
  }
}

export { FALLBACK_COLLECTIONS };
