'use strict';

import { canonicalize } from '../../utils/canonical.js';

const BLOCKING_SORT_STAGES = new Set(['SORT', 'SORT_KEY_GENERATOR']);
const COLLECTION_SCAN_STAGES = new Set(['COLLSCAN']);
const INDEX_SCAN_STAGES = new Set(['IXSCAN', 'DISTINCT_SCAN', 'COUNT_SCAN', 'EXPRESS_IXSCAN']);
const FETCH_STAGES = new Set(['FETCH']);
const INTERSECTION_STAGES = new Set(['AND_HASH', 'AND_SORTED']);
const WRITE_STAGES = new Set(['UPDATE', 'DELETE', 'BATCHED_DELETE']);
const EXPENSIVE_AGGREGATION_STAGES = new Set(['$lookup', '$graphLookup', '$unwind', '$group', '$setWindowFields', '$facet']);

function finite(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function frozen(value) {
  if (Array.isArray(value)) return Object.freeze(value.map(frozen));
  if (!value || typeof value !== 'object') return value;
  return Object.freeze(Object.fromEntries(Object.entries(value).map(([key, item]) => [key, frozen(item)])));
}

function issue(level, code, message, details = null, evidence = null) {
  return Object.freeze({ level, code, message, details: details ? frozen(details) : null, evidence: evidence ? frozen(evidence) : null });
}

function recognizedStage(value) {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function aggregationStageName(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return Object.keys(value).find((key) => key.startsWith('$')) || null;
}

function nodeDetails(value) {
  const details = Object.create(null);
  for (const key of [
    'indexName', 'keyPattern', 'indexBounds', 'direction', 'filter', 'sortPattern',
    'inputStage', 'nReturned', 'executionTimeMillisEstimate', 'works', 'advanced',
    'needTime', 'needYield', 'saveState', 'restoreState', 'isEOF', 'docsExamined',
    'keysExamined', 'totalDocsExamined', 'totalKeysExamined', 'spills', 'spilledRecords',
    'spilledDataStorageSize', 'usedDisk', 'memLimit', 'limitAmount', 'skipAmount',
    'collectionScans', 'indexesUsed', 'planNodeId', 'slotBasedPlan',
  ]) {
    if (value?.[key] !== undefined && key !== 'inputStage') details[key] = value[key];
  }
  return details;
}

/** Immutable, version-tolerant representation of a MongoDB explain plan. */
export class QueryPlanAst {
  constructor(options = {}) {
    this.nodes = Object.freeze(options.nodes || []);
    this.roots = Object.freeze(options.roots || []);
    this.execution = frozen(options.execution || {});
    this.planner = frozen(options.planner || {});
    this.server = frozen(options.server || {});
    this.shards = frozen(options.shards || {});
    this.fingerprint = options.fingerprint || canonicalize({ nodes: this.nodes, execution: this.execution });
    Object.freeze(this);
  }

  stages(...names) {
    const accepted = new Set(names.flat().map(String));
    return Object.freeze(this.nodes.filter((node) => accepted.has(node.stage)));
  }

  has(stage) { return this.nodes.some((node) => node.stage === stage); }
  indexes() {
    return Object.freeze(Array.from(new Set(this.nodes.map((node) => node.details?.indexName).filter(Boolean))).sort());
  }

  toJSON() {
    return {
      nodes: this.nodes,
      roots: this.roots,
      execution: this.execution,
      planner: this.planner,
      server: this.server,
      shards: this.shards,
      fingerprint: this.fingerprint,
    };
  }
}

function parsePlan(explain = {}) {
  const nodes = [];
  const roots = [];
  const visited = new WeakSet();

  const visit = (value, path = '$', parent = null, relation = null) => {
    if (!value || typeof value !== 'object') return null;
    if (visited.has(value)) return null;
    visited.add(value);

    const stage = recognizedStage(value.stage) || aggregationStageName(value);
    let nodeId = parent;
    if (stage) {
      nodeId = nodes.length;
      const node = Object.freeze({
        id: nodeId,
        stage,
        path,
        parent,
        relation,
        details: frozen(nodeDetails(value)),
      });
      nodes.push(node);
      if (parent == null) roots.push(nodeId);
    }

    for (const [key, child] of Object.entries(value)) {
      if (key === 'rejectedPlans' || key === 'cachedPlan') continue;
      if (Array.isArray(child)) {
        for (let index = 0; index < child.length; index++) {
          const item = child[index];
          if (item && typeof item === 'object') visit(item, `${path}.${key}[${index}]`, nodeId, key);
        }
      } else if (child && typeof child === 'object') {
        visit(child, `${path}.${key}`, nodeId, key);
      }
    }
    return nodeId;
  };

  const candidates = [
    explain.queryPlanner?.winningPlan,
    explain.queryPlanner?.winningPlan?.queryPlan,
    explain.executionStats?.executionStages,
    explain.stages,
    explain.shards,
    explain,
  ].filter(Boolean);
  for (let index = 0; index < candidates.length; index++) visit(candidates[index], `$root[${index}]`);

  const execution = explain.executionStats
    || explain.stages?.at?.(-1)?.$cursor?.executionStats
    || explain.queryPlanner?.winningPlan?.executionStats
    || {};
  const planner = explain.queryPlanner || explain.stages?.find?.((entry) => entry?.$cursor)?.$cursor?.queryPlanner || {};
  const server = explain.serverInfo || {};
  const shards = explain.shards || {};
  return new QueryPlanAst({ nodes, roots, execution, planner, server, shards });
}

function collectRejectedPlans(explain = {}) {
  const output = [];
  const visit = (value, path = '$', seen = new WeakSet()) => {
    if (!value || typeof value !== 'object' || seen.has(value)) return;
    seen.add(value);
    if (Array.isArray(value.rejectedPlans)) {
      output.push(...value.rejectedPlans.map((plan, index) => Object.freeze({ path: `${path}.rejectedPlans[${index}]`, plan: frozen(plan) })));
    }
    for (const [key, child] of Object.entries(value)) {
      if (Array.isArray(child)) child.forEach((item, index) => visit(item, `${path}.${key}[${index}]`, seen));
      else visit(child, `${path}.${key}`, seen);
    }
  };
  visit(explain);
  return Object.freeze(output);
}

function summarizeExecution(ast) {
  const execution = ast.execution || {};
  const examined = finite(execution.totalDocsExamined ?? execution.docsExamined);
  const keysExamined = finite(execution.totalKeysExamined ?? execution.keysExamined);
  const returned = finite(execution.nReturned);
  const ratio = returned > 0 ? examined / returned : examined;
  const keyRatio = returned > 0 ? keysExamined / returned : keysExamined;
  const executionTimeMillis = finite(execution.executionTimeMillis, null);
  const spills = ast.nodes.reduce((total, node) => total + finite(node.details?.spills), 0);
  const usedDisk = ast.nodes.some((node) => node.details?.usedDisk === true || finite(node.details?.spilledDataStorageSize) > 0);
  return Object.freeze({ examined, keysExamined, returned, ratio, keyRatio, executionTimeMillis, spills, usedDisk });
}

/**
 * Structural explain analyzer. It never string-searches an explain document,
 * understands nested/sharded/aggregation plans, and returns evidence for every
 * recommendation so Studio can show why a plan was rejected.
 */
export class QueryPlanAnalyzer {
  parse(explain = {}) { return parsePlan(explain); }

  analyze(explain = {}, policy = {}) {
    const ast = this.parse(explain);
    const stats = summarizeExecution(ast);
    const issues = [];
    const rejectedPlans = collectRejectedPlans(explain);
    const collectionScans = ast.nodes.filter((node) => COLLECTION_SCAN_STAGES.has(node.stage));
    const blockingSorts = ast.nodes.filter((node) => BLOCKING_SORT_STAGES.has(node.stage));
    const indexScans = ast.nodes.filter((node) => INDEX_SCAN_STAGES.has(node.stage));
    const fetches = ast.nodes.filter((node) => FETCH_STAGES.has(node.stage));
    const intersections = ast.nodes.filter((node) => INTERSECTION_STAGES.has(node.stage));
    const writes = ast.nodes.filter((node) => WRITE_STAGES.has(node.stage));
    const expensive = ast.nodes.filter((node) => EXPENSIVE_AGGREGATION_STAGES.has(node.stage));

    if (collectionScans.length) {
      const allowed = policy.allowCollectionScan === true && policy.rejectCollectionScan !== true;
      issues.push(issue(
        allowed ? 'warning' : 'error',
        'DATA_QUERY_COLLECTION_SCAN',
        `Query plan contains ${collectionScans.length} collection scan${collectionScans.length === 1 ? '' : 's'}.`,
        { count: collectionScans.length },
        collectionScans,
      ));
    }
    if (blockingSorts.length) {
      const indexedSort = blockingSorts.every((node) => node.parent != null && indexScans.some((index) => index.parent === node.parent));
      issues.push(issue(
        policy.rejectBlockingSort === true ? 'error' : 'warning',
        'DATA_QUERY_BLOCKING_SORT',
        indexedSort ? 'Query plan includes an explicit blocking sort stage.' : 'Query may perform an unindexed blocking sort.',
        { count: blockingSorts.length, indexedSort },
        blockingSorts,
      ));
    }
    if (policy.requireCovered === true && fetches.length) {
      issues.push(issue('error', 'DATA_QUERY_NOT_COVERED', 'Query requires document fetches and is not index-covered.', { fetchStages: fetches.length }, fetches));
    } else if (fetches.length && policy.warnFetch !== false) {
      issues.push(issue('info', 'DATA_QUERY_FETCH', 'Query reads full documents after index traversal.', { fetchStages: fetches.length }, fetches));
    }
    if (intersections.length) {
      issues.push(issue('info', 'DATA_QUERY_INDEX_INTERSECTION', 'Query uses index intersection; a purpose-built compound index may be faster.', { count: intersections.length }, intersections));
    }
    if (stats.ratio > finite(policy.maxExaminedRatio, 100)) {
      issues.push(issue(
        policy.rejectExaminedRatio === true ? 'error' : 'warning',
        'DATA_QUERY_EXAMINED_RATIO',
        `Documents examined/returned ratio is ${stats.ratio.toFixed(2)}.`,
        { examined: stats.examined, returned: stats.returned, ratio: stats.ratio, maximum: finite(policy.maxExaminedRatio, 100) },
      ));
    }
    if (stats.keyRatio > finite(policy.maxKeysExaminedRatio, 1_000)) {
      issues.push(issue('warning', 'DATA_QUERY_KEYS_EXAMINED_RATIO', `Keys examined/returned ratio is ${stats.keyRatio.toFixed(2)}.`, {
        keysExamined: stats.keysExamined, returned: stats.returned, ratio: stats.keyRatio,
      }));
    }
    if (stats.executionTimeMillis != null && stats.executionTimeMillis > finite(policy.maxExecutionMs, 1_000)) {
      issues.push(issue(
        policy.rejectSlow === true ? 'error' : 'warning',
        'DATA_QUERY_SLOW',
        `Query took ${stats.executionTimeMillis}ms.`,
        { executionTimeMillis: stats.executionTimeMillis, maximum: finite(policy.maxExecutionMs, 1_000) },
      ));
    }
    if (stats.spills > 0 || stats.usedDisk) {
      issues.push(issue(
        policy.rejectDiskSpill === true ? 'error' : 'warning',
        'DATA_QUERY_DISK_SPILL',
        'Query plan spilled intermediate data to disk.',
        { spills: stats.spills, usedDisk: stats.usedDisk },
        ast.nodes.filter((node) => finite(node.details?.spills) > 0 || node.details?.usedDisk === true),
      ));
    }
    if (expensive.length) {
      issues.push(issue('info', 'DATA_QUERY_EXPENSIVE_AGGREGATION', 'Aggregation contains stages that deserve cardinality and index review.', {
        stages: expensive.map((node) => node.stage),
      }, expensive));
    }
    if (rejectedPlans.length > finite(policy.maxRejectedPlans, 8)) {
      issues.push(issue('info', 'DATA_QUERY_MANY_REJECTED_PLANS', `Planner evaluated ${rejectedPlans.length} rejected plans.`, { count: rejectedPlans.length }));
    }
    if (writes.length && policy.readOnly === true) {
      issues.push(issue('error', 'DATA_QUERY_WRITE_STAGE', 'Read-only query policy encountered a write execution stage.', { stages: writes.map((node) => node.stage) }, writes));
    }
    if (policy.requireIndex === true && !indexScans.length) {
      issues.push(issue('error', 'DATA_QUERY_INDEX_REQUIRED', 'Query policy requires an index scan but none was present.'));
    }

    const indexes = ast.indexes();
    const recommendations = [];
    if (collectionScans.length) recommendations.push('Add an index matching equality predicates, sort fields, then range predicates.');
    if (blockingSorts.length) recommendations.push('Extend a compound index so its key order can satisfy the requested sort.');
    if (stats.ratio > finite(policy.maxExaminedRatio, 100)) recommendations.push('Reduce scan selectivity or add a partial/compound index aligned with tenant and soft-delete predicates.');
    if (intersections.length) recommendations.push('Benchmark a single compound index against the current index intersection.');
    if (stats.usedDisk) recommendations.push('Reduce aggregation cardinality before sort/group stages or add supporting indexes.');

    return Object.freeze({
      ok: !issues.some((entry) => entry.level === 'error'),
      issues: Object.freeze(issues),
      stats,
      indexes,
      rejectedPlans,
      recommendations: Object.freeze(Array.from(new Set(recommendations))),
      ast,
      planFingerprint: ast.fingerprint,
      evidence: Object.freeze({
        collectionScans: Object.freeze(collectionScans),
        blockingSorts: Object.freeze(blockingSorts),
        indexScans: Object.freeze(indexScans),
        fetches: Object.freeze(fetches),
        intersections: Object.freeze(intersections),
      }),
    });
  }
}

export default QueryPlanAnalyzer;
