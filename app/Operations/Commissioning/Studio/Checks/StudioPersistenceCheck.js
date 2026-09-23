'use strict';

import CommissioningCheck, { CHECK_STATUS } from '../../Contracts/CommissioningCheck.js';
import { collectionNames } from '../Support/database.js';

const REQUIRED_METHODS = Object.freeze([
  'transaction', 'getEngagement', 'listClientEngagements', 'createRecord', 'getRecord',
  'updateRecord', 'listRecords', 'appendAudit', 'listAudit', 'appendOutbox',
  'listOutbox', 'saveClientProjection', 'getClientProjection', 'diagnostics',
]);

export default class StudioPersistenceCheck extends CommissioningCheck {
  constructor() {
    super({
      id: 'studio.persistence',
      title: 'Studio durable persistence authority',
      description: 'Confirms repository contracts and migrated RawMongo collections.',
      modes: ['preflight', 'acceptance', 'restart', 'recovery'],
    });
  }

  async run({ config, studio, database }) {
    const repository = studio?.studioRepository;
    const missingMethods = REQUIRED_METHODS.filter((method) => typeof repository?.[method] !== 'function');
    const names = await collectionNames(database);
    const existing = new Set(names);
    const missingCollections = config.expectedCollections.filter((name) => !existing.has(name));
    const diagnostics = typeof repository?.diagnostics === 'function'
      ? await repository.diagnostics()
      : null;

    const productionFailure = config.requireProductionDrivers
      && studio?.config?.driver !== 'rawmongo';
    const missingMetadata = config.requireProductionDrivers && names.length === 0;
    const failed = missingMethods.length || missingCollections.length || productionFailure || missingMetadata;

    return {
      status: failed
        ? (config.mode === 'preflight' && !config.requireProductionDrivers ? CHECK_STATUS.BLOCKED : CHECK_STATUS.FAIL)
        : CHECK_STATUS.PASS,
      summary: failed
        ? 'Studio persistence is incomplete or not migrated.'
        : 'Studio persistence and collection authority are available.',
      evidence: {
        repository: repository?.constructor?.name || null,
        driver: studio?.config?.driver || null,
        missingMethods,
        discoveredCollections: names.length,
        missingCollections,
        diagnostics,
      },
      recommendations: [
        ...missingMethods.map((method) => `Implement StudioRepository.${method}().`),
        ...missingCollections.map((name) => `Apply the migration for collection ${name}.`),
      ],
    };
  }
}
