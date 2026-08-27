'use strict';

import Controller from '#routes-http/controller/Controller.js';
import {
  FPL_KNOWLEDGE_REGISTRY,
  FPL_KNOWLEDGE_SUMMARY,
} from '#app/Knowledge/Records/FirstPrincipleLabKnowledgeRegistry.js';

const RECORD_VIEWS = Object.freeze({
  'research-project': 'research.records.project',
  'research-question': 'research.records.question',
  investigation: 'research.records.investigation',
  evidence: 'research.records.evidence',
  finding: 'research.records.finding',
  'production-validation': 'research.records.production-validation',
  publication: 'publications.records.publication',
  artifact: 'artifacts.show',
});

export default class KnowledgeRecordController extends Controller {
  project(req) {
    return this.showRecord('research-project', req?.params?.record, req);
  }

  question(req) {
    return this.showRecord('research-question', req?.params?.record, req);
  }

  investigation(req) {
    return this.showRecord('investigation', req?.params?.record, req);
  }

  evidence(req) {
    return this.showRecord('evidence', req?.params?.record, req);
  }

  finding(req) {
    return this.showRecord('finding', req?.params?.record, req);
  }

  productionValidation(req) {
    return this.showRecord('production-validation', req?.params?.record, req);
  }

  publication(req) {
    return this.showRecord('publication', req?.params?.record, req);
  }

  artifact(req) {
    return this.showRecord('artifact', req?.params?.record, req);
  }

  researchRevision(req) {
    return this.showRevision(req, 'research');
  }

  publicationRevision(req) {
    return this.showRevision(req, 'publication');
  }

  showRecord(type, requestedValue, req) {
    const requested = String(requestedValue || '').trim();
    const record = FPL_KNOWLEDGE_REGISTRY.find(type, requested);
    if (!record) return this.notFound(type, requested);

    if (requestPath(req) !== record.canonicalPath) {
      return this.redirectResult(record.canonicalPath, 301);
    }

    const section = record.type === 'publication' ? 'publications' : 'research';
    const themeColor = record.type === 'publication' ? '#fffdf8' : '#f4f1e9';

    return this.viewResult(RECORD_VIEWS[type], {
      title: `${record.title} — First Principle Lab`,
      description: record.summary,
      bodyClass: `fpl-page fpl-page--${section} fpl-knowledge-record fpl-knowledge-record--${type}`,
      themeColor,
      section,
      researchPage: section === 'research' ? researchPageFor(type) : null,
      publicationPage: section === 'publications' ? 'publication' : null,
      record,
      recordTypeLabel: FPL_KNOWLEDGE_REGISTRY.typeLabel(type),
      related: FPL_KNOWLEDGE_REGISTRY.related(record),
      recordHistory: FPL_KNOWLEDGE_REGISTRY.history(record),
      knowledgeSummary: FPL_KNOWLEDGE_SUMMARY,
    });
  }

  showRevision(req, domain) {
    const requested = String(req?.params?.revision || '').trim();
    const revision = FPL_KNOWLEDGE_REGISTRY.revision(requested);
    if (!revision) return this.notFound('revision', requested);

    const parentRecord = FPL_KNOWLEDGE_REGISTRY.byId(revision.recordId);
    const publication = parentRecord?.type === 'publication';
    if ((domain === 'publication') !== publication) {
      return this.redirectResult(revision.canonicalPath, 301);
    }

    const view = publication
      ? 'publications.records.revision'
      : 'research.records.revision';
    const section = publication ? 'publications' : 'research';

    return this.viewResult(view, {
      title: `${revision.recordTitle} — Revision ${revision.number}`,
      description: revision.summary,
      bodyClass: `fpl-page fpl-page--${section} fpl-knowledge-record fpl-knowledge-record--revision`,
      themeColor: publication ? '#fffdf8' : '#f4f1e9',
      section,
      researchPage: publication ? null : 'revision',
      publicationPage: publication ? 'revision' : null,
      revision,
      parentRecord,
      recordTypeLabel: 'Revision',
      related: parentRecord ? FPL_KNOWLEDGE_REGISTRY.related(parentRecord) : null,
      recordHistory: parentRecord ? FPL_KNOWLEDGE_REGISTRY.history(parentRecord) : Object.freeze([]),
      knowledgeSummary: FPL_KNOWLEDGE_SUMMARY,
    });
  }

  notFound(type, requested) {
    return this.viewResult('errors.404', {
      title: 'Institutional Record Not Found — First Principle Lab',
      description: `The requested First Principle Lab ${type} record could not be found.`,
      bodyClass: 'fpl-page fpl-page--not-found',
      robots: 'noindex, follow',
      themeColor: '#f4f1e9',
      requestedRecord: requested || null,
    }, 404);
  }
}

function researchPageFor(type) {
  return ({
    'research-project': 'project',
    'research-question': 'question',
    investigation: 'investigation',
    evidence: 'evidence',
    finding: 'finding',
    'production-validation': 'production-validation',
    artifact: 'artifact',
  })[type] || 'record';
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
