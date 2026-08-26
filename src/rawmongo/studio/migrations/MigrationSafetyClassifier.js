'use strict';

const RULES = Object.freeze({
  createCollection: 'safe',
  createIndex: 'online',
  addOptionalField: 'safe',
  addRequiredField: 'backfill-required',
  changeValidator: 'review',
  rebuildIndex: 'index-rebuild',
  changeCollectionOption: 'collection-rebuild',
  dropField: 'destructive',
  dropIndex: 'destructive',
  dropCollection: 'destructive',
  renameCollection: 'review',
  enablePreImages: 'review',
  unknown: 'unsupported',
});

const RISK_WEIGHT = Object.freeze({ low: 0, medium: 1, high: 2, critical: 3 });

function riskAtLeast(left, right) { return RISK_WEIGHT[left] >= RISK_WEIGHT[right] ? left : right; }
function count(value) { const number = Number(value); return Number.isFinite(number) && number >= 0 ? number : null; }
function bytes(value) { const number = Number(value); return Number.isFinite(number) && number >= 0 ? number : null; }
function frozen(value) {
  if (Array.isArray(value)) return Object.freeze(value.map(frozen));
  if (!value || typeof value !== 'object') return value;
  return Object.freeze(Object.fromEntries(Object.entries(value).map(([key, item]) => [key, frozen(item)])));
}

/** Evidence-aware deployment risk classifier used by Data Studio and CLI plans. */
export class MigrationSafetyClassifier {
  constructor(options = {}) {
    this.largeCollectionDocuments = count(options.largeCollectionDocuments) ?? 10_000_000;
    this.largeCollectionBytes = bytes(options.largeCollectionBytes) ?? 10 * 1024 * 1024 * 1024;
    this.replicationLagWarningMS = Number(options.replicationLagWarningMS || 10_000);
  }

  classify(change = {}, context = {}) {
    const type = String(change.type || 'unknown');
    const safety = String(change.safety || RULES[type] || 'unsupported');
    const evidence = { ...(context.evidence || {}), ...(change.evidence || {}) };
    const documentCount = count(evidence.documentCount ?? evidence.documents);
    const storageBytes = bytes(evidence.storageBytes ?? evidence.sizeBytes);
    const replicationLagMS = Number(evidence.replicationLagMS ?? 0) || 0;
    const topologyType = evidence.topologyType || null;
    const onlineBuildSupported = evidence.onlineBuildSupported !== false;
    const rollbackSupported = change.rollbackSupported !== false && !['dropCollection', 'dropField'].includes(type);
    const destructive = safety === 'destructive';
    const requiresBackfill = safety === 'backfill-required' || change.requiresBackfill === true;
    const collectionLarge = (documentCount != null && documentCount >= this.largeCollectionDocuments)
      || (storageBytes != null && storageBytes >= this.largeCollectionBytes);

    let risk = destructive ? 'critical'
      : ['collection-rebuild', 'unsupported'].includes(safety) ? 'high'
        : ['index-rebuild', 'backfill-required', 'review'].includes(safety) ? 'medium'
          : 'low';
    const reasons = [];

    if (destructive) reasons.push('operation-removes-existing-data-or-schema');
    if (requiresBackfill) reasons.push('application-and-schema-must-remain-compatible-during-backfill');
    if (collectionLarge) { risk = riskAtLeast(risk, 'high'); reasons.push('large-collection'); }
    if (replicationLagMS > this.replicationLagWarningMS) { risk = riskAtLeast(risk, 'high'); reasons.push('replication-lag-elevated'); }
    if (type === 'createIndex' && !onlineBuildSupported) { risk = riskAtLeast(risk, 'high'); reasons.push('online-index-build-unavailable'); }
    if (type === 'rebuildIndex' && collectionLarge) reasons.push('large-index-rebuild');
    if (type === 'changeValidator' && change.validationAction === 'error') reasons.push('validator-may-reject-old-application-writes');
    if (type === 'renameCollection' && change.dropTarget === true) { risk = 'critical'; reasons.push('rename-overwrites-target'); }
    if (topologyType === 'Single' || topologyType === 'Standalone') {
      if (['index-rebuild', 'collection-rebuild', 'backfill-required'].includes(safety)) {
        risk = riskAtLeast(risk, 'high'); reasons.push('no-replica-failover');
      }
    }
    if (!rollbackSupported) { risk = riskAtLeast(risk, destructive ? 'critical' : 'high'); reasons.push('rollback-not-automatic'); }

    const online = ['safe', 'online'].includes(safety)
      && (!collectionLarge || type !== 'createIndex' || onlineBuildSupported)
      && change.online !== false;
    const approvals = [];
    if (risk === 'critical') approvals.push('database-owner', 'deployment-owner');
    else if (risk === 'high') approvals.push('database-owner');
    if (destructive) approvals.push('destructive-intent');
    if (requiresBackfill) approvals.push('backfill-plan');
    if (change.requiresMaintenanceWindow === true || !online) approvals.push('maintenance-window');

    const confidenceInputs = [documentCount, storageBytes, topologyType, evidence.serverVersion, evidence.currentIndexes].filter((value) => value != null).length;
    const confidence = evidence.authoritative === true ? 'high' : confidenceInputs >= 3 ? 'high' : confidenceInputs >= 1 ? 'medium' : 'low';

    return Object.freeze({
      ...change,
      type,
      safety,
      risk,
      confidence,
      destructive,
      requiresBackfill,
      online,
      rollbackSupported,
      requiresMaintenanceWindow: change.requiresMaintenanceWindow === true || !online,
      approvals: Object.freeze(Array.from(new Set(approvals))),
      reasons: Object.freeze(Array.from(new Set(reasons))),
      evidence: frozen({
        documentCount,
        storageBytes,
        replicationLagMS,
        topologyType,
        onlineBuildSupported,
        serverVersion: evidence.serverVersion || null,
        wireVersion: evidence.wireVersion ?? null,
        featureCompatibilityVersion: evidence.featureCompatibilityVersion || null,
        currentIndexes: evidence.currentIndexes || null,
      }),
    });
  }

  classifyAll(changes = [], context = {}) {
    const classified = changes.map((entry) => this.classify(entry, context));
    const highestRisk = classified.reduce((risk, entry) => riskAtLeast(risk, entry.risk), 'low');
    return Object.freeze({
      changes: Object.freeze(classified),
      safe: !classified.some((entry) => ['destructive', 'unsupported'].includes(entry.safety) || entry.risk === 'critical'),
      online: classified.every((entry) => entry.online),
      highestRisk,
      destructive: classified.filter((entry) => entry.destructive).length,
      backfills: classified.filter((entry) => entry.requiresBackfill).length,
      approvals: Object.freeze(Array.from(new Set(classified.flatMap((entry) => entry.approvals)))),
    });
  }
}

export default MigrationSafetyClassifier;
