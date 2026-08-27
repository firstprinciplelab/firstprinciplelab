'use strict';

import Controller from '#routes-http/controller/Controller.js';
import RAWNODE_PUBLIC_CATALOGUE from '#app/Technologies/RawNode/RawNodePublicCatalogue.js';
import RAWNODE_RECORD_REGISTRY from '#app/Technologies/RawNode/Records/RawNodeRecordRegistry.js';
import { rawNodeKnowledgeRelationships } from '#app/Technologies/RawNode/Records/RawNodeKnowledgeRelationships.js';

const RECORD_VIEWS = Object.freeze({
  primitive: 'technologies.rawnode.records.primitive',
  release: 'technologies.rawnode.records.release',
  benchmark: 'technologies.rawnode.records.benchmark',
  'production-validation': 'technologies.rawnode.records.production-validation',
  'capability-gap': 'technologies.rawnode.records.capability-gap',
  'governance-decision': 'technologies.rawnode.records.governance-decision',
  revision: 'technologies.rawnode.records.revision',
});

const PAGE_BY_TYPE = Object.freeze({
  primitive: 'primitives',
  release: 'releases',
  benchmark: 'records',
  'production-validation': 'records',
  'capability-gap': 'records',
  'governance-decision': 'governance',
  revision: 'history',
});

/**
 * Dynamic public record controller.
 *
 * All lookups use the immutable, boot-validated record registry. Aliases and
 * stable IDs redirect to the canonical path, so record identity survives title
 * or display-slug changes without request-time I/O.
 */
export default class RawNodeRecordController extends Controller {
  primitive(req) {
    return this.showRecord('primitive', req?.params?.primitive, req);
  }

  release(req) {
    return this.showRecord('release', req?.params?.version, req);
  }

  benchmark(req) {
    return this.showRecord('benchmark', req?.params?.record, req);
  }

  productionValidation(req) {
    return this.showRecord('production-validation', req?.params?.record, req);
  }

  capabilityGap(req) {
    return this.showRecord('capability-gap', req?.params?.record, req);
  }

  governanceDecision(req) {
    return this.showRecord('governance-decision', req?.params?.record, req);
  }

  revision(req) {
    const requested = String(req?.params?.revision || '').trim();
    const entry = RAWNODE_RECORD_REGISTRY.revision(requested);
    if (!entry) return this.notFound('revision', requested);

    const parent = RAWNODE_RECORD_REGISTRY.byId(entry.recordId);
    return this.viewResult(RECORD_VIEWS.revision, {
      title: `${entry.recordTitle} — Revision ${entry.number}`,
      description: entry.summary,
      bodyClass: 'fpl-page fpl-page--rawnode fpl-rawnode-page fpl-rawnode-page--record fpl-rawnode-page--revision',
      themeColor: '#0a111b',
      section: 'technologies',
      technology: 'rawnode',
      rawnodePage: 'history',
      rawnode: RAWNODE_PUBLIC_CATALOGUE,
      recordSummary: RAWNODE_RECORD_REGISTRY.snapshot(),
      revision: entry,
      parentRecord: parent,
      related: parent ? RAWNODE_RECORD_REGISTRY.related(parent) : null,
      knowledgeRelationships: parent ? rawNodeKnowledgeRelationships(parent) : Object.freeze([]),
      recordHistory: parent ? RAWNODE_RECORD_REGISTRY.history(parent) : Object.freeze([]),
    });
  }

  showRecord(type, requestedValue, req) {
    const requested = String(requestedValue || '').trim();
    const record = RAWNODE_RECORD_REGISTRY.find(type, requested);
    if (!record) return this.notFound(type, requested);

    if (requestPath(req) !== record.canonicalPath) {
      return this.redirectResult(record.canonicalPath, 301);
    }

    return this.viewResult(RECORD_VIEWS[type], {
      title: `${record.title} — First Principle Lab`,
      description: record.summary,
      bodyClass: `fpl-page fpl-page--rawnode fpl-rawnode-page fpl-rawnode-page--record fpl-rawnode-page--record-${type}`,
      themeColor: '#0a111b',
      section: 'technologies',
      technology: 'rawnode',
      rawnodePage: PAGE_BY_TYPE[type],
      rawnode: RAWNODE_PUBLIC_CATALOGUE,
      recordSummary: RAWNODE_RECORD_REGISTRY.snapshot(),
      record,
      recordTypeLabel: RAWNODE_RECORD_REGISTRY.typeLabel(type),
      related: RAWNODE_RECORD_REGISTRY.related(record),
      knowledgeRelationships: rawNodeKnowledgeRelationships(record),
      recordHistory: RAWNODE_RECORD_REGISTRY.history(record),
    });
  }

  notFound(type, requested) {
    return this.viewResult('errors.404', {
      title: 'RawNode Record Not Found — First Principle Lab',
      description: `The requested RawNode ${type} record could not be found.`,
      bodyClass: 'fpl-page fpl-page--not-found',
      robots: 'noindex, follow',
      themeColor: '#f4f1e9',
      requestedRecord: requested || null,
    }, 404);
  }
}

function requestPath(req) {
  const source = typeof req?.path === 'function'
    ? req.path()
    : req?.pathname ?? req?.path ?? req?.url ?? req?.raw?.url ?? '';

  const raw = String(source || '');
  const queryIndex = raw.indexOf('?');
  const hashIndex = raw.indexOf('#');
  const cutAt = [queryIndex, hashIndex]
    .filter((index) => index >= 0)
    .reduce((minimum, index) => Math.min(minimum, index), raw.length);

  return raw.slice(0, cutAt).replace(/\/+$/, '') || '/';
}
