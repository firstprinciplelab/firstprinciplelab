'use strict';

import Controller from '#routes-http/controller/Controller.js';
import RAWNODE_PUBLIC_CATALOGUE from '#app/Technologies/RawNode/RawNodePublicCatalogue.js';
import RAWNODE_RECORD_REGISTRY from '#app/Technologies/RawNode/Records/RawNodeRecordRegistry.js';

export const RAWNODE_PUBLIC_PAGES = Object.freeze({
  overview: Object.freeze({
    view: 'technologies.rawnode.index',
    title: 'RawNode — First Principle Lab Flagship Technology',
    description: 'Explore RawNode as a primitive-first Node.js application, multiprotocol, and distributed-systems platform engineered from native foundations.',
    bodyClass: 'fpl-page fpl-page--rawnode fpl-rawnode-page fpl-rawnode-page--overview',
    themeColor: '#0a111b',
    rawnodePage: 'overview',
  }),
  architecture: Object.freeze({
    view: 'technologies.rawnode.architecture',
    title: 'RawNode Architecture — First Principle Lab',
    description: 'Understand how RawNode composes Node.js primitives, lifecycle, protocols, routing, application runtimes, data, security, and operations.',
    bodyClass: 'fpl-page fpl-page--rawnode fpl-rawnode-page fpl-rawnode-page--architecture',
    themeColor: '#0a111b',
    rawnodePage: 'architecture',
  }),
  primitives: Object.freeze({
    view: 'technologies.rawnode.primitives',
    title: 'RawNode Primitives — First Principle Lab',
    description: 'Explore the canonical RawNode primitive catalogue: 37 source-verified modules organized into seven architectural families, each with a durable public record.',
    bodyClass: 'fpl-page fpl-page--rawnode fpl-rawnode-page fpl-rawnode-page--primitives',
    themeColor: '#0a111b',
    rawnodePage: 'primitives',
  }),
  capabilities: Object.freeze({
    view: 'technologies.rawnode.capabilities',
    title: 'RawNode Capabilities — First Principle Lab',
    description: 'See how RawNode primitives compose into application, networking, realtime, data, security, operations, and distributed-systems capabilities.',
    bodyClass: 'fpl-page fpl-page--rawnode fpl-rawnode-page fpl-rawnode-page--capabilities',
    themeColor: '#0a111b',
    rawnodePage: 'capabilities',
  }),
  maturity: Object.freeze({
    view: 'technologies.rawnode.maturity',
    title: 'RawNode Maturity — First Principle Lab',
    description: 'Understand the evidence-based maturity language used for RawNode capabilities, releases, production validation, deprecation, and supersession.',
    bodyClass: 'fpl-page fpl-page--rawnode fpl-rawnode-page fpl-rawnode-page--maturity',
    themeColor: '#0a111b',
    rawnodePage: 'maturity',
  }),
  releases: Object.freeze({
    view: 'technologies.rawnode.releases',
    title: 'RawNode Releases — First Principle Lab',
    description: 'Review RawNode release authority records joining version, source revision, compatibility, evidence, limitations, rollback, and approval.',
    bodyClass: 'fpl-page fpl-page--rawnode fpl-rawnode-page fpl-rawnode-page--releases',
    themeColor: '#0a111b',
    rawnodePage: 'releases',
  }),
  evidence: Object.freeze({
    view: 'technologies.rawnode.evidence',
    title: 'RawNode Evidence — First Principle Lab',
    description: 'Review the evidence standard and the current RawNode benchmark and production-validation registers.',
    bodyClass: 'fpl-page fpl-page--rawnode fpl-rawnode-page fpl-rawnode-page--evidence',
    themeColor: '#0a111b',
    rawnodePage: 'evidence',
  }),
  benchmarks: Object.freeze({
    view: 'technologies.rawnode.benchmarks',
    title: 'RawNode Benchmarks — First Principle Lab',
    description: 'Review RawNode benchmark methodologies, plans, raw-output status, limitations, and publication authority.',
    bodyClass: 'fpl-page fpl-page--rawnode fpl-rawnode-page fpl-rawnode-page--benchmarks',
    themeColor: '#0a111b',
    rawnodePage: 'records',
  }),
  productionValidation: Object.freeze({
    view: 'technologies.rawnode.production-validation',
    title: 'RawNode Production Validation — First Principle Lab',
    description: 'Review version-specific RawNode production-validation and pre-production integration records with explicit scope and limitations.',
    bodyClass: 'fpl-page fpl-page--rawnode fpl-rawnode-page fpl-rawnode-page--production-validation',
    themeColor: '#0a111b',
    rawnodePage: 'records',
  }),
  capabilityGaps: Object.freeze({
    view: 'technologies.rawnode.capability-gaps',
    title: 'RawNode Capability Gaps — First Principle Lab',
    description: 'Review RawNode YES, NOT YET, and SHOULD NOT ownership decisions with verification and release paths.',
    bodyClass: 'fpl-page fpl-page--rawnode fpl-rawnode-page fpl-rawnode-page--capability-gaps',
    themeColor: '#0a111b',
    rawnodePage: 'records',
  }),
  records: Object.freeze({
    view: 'technologies.rawnode.records.index',
    title: 'RawNode Technology Records — First Principle Lab',
    description: 'Navigate the RawNode record graph across primitives, releases, benchmarks, production validation, capability gaps, governance decisions, and revisions.',
    bodyClass: 'fpl-page fpl-page--rawnode fpl-rawnode-page fpl-rawnode-page--records',
    themeColor: '#0a111b',
    rawnodePage: 'records',
  }),
  governance: Object.freeze({
    view: 'technologies.rawnode.governance',
    title: 'RawNode Governance — First Principle Lab',
    description: 'Review accepted RawNode governance decisions, alternatives, rationale, evidence, consequences, and supersession state.',
    bodyClass: 'fpl-page fpl-page--rawnode fpl-rawnode-page fpl-rawnode-page--governance',
    themeColor: '#0a111b',
    rawnodePage: 'governance',
  }),
  history: Object.freeze({
    view: 'technologies.rawnode.history',
    title: 'RawNode Revision History — First Principle Lab',
    description: 'Review append-oriented revisions across RawNode primitive, release, evidence, validation, capability-gap, and governance records.',
    bodyClass: 'fpl-page fpl-page--rawnode fpl-rawnode-page fpl-rawnode-page--history',
    themeColor: '#0a111b',
    rawnodePage: 'history',
  }),
  security: Object.freeze({
    view: 'technologies.rawnode.security',
    title: 'RawNode Security — First Principle Lab',
    description: 'Explore RawNode security architecture across identity, authorization, cryptography, posture, policy, audit, admission, risk, incidents, and tenancy.',
    bodyClass: 'fpl-page fpl-page--rawnode fpl-rawnode-page fpl-rawnode-page--security',
    themeColor: '#0a111b',
    rawnodePage: 'security',
  }),
  limitations: Object.freeze({
    view: 'technologies.rawnode.known-limitations',
    title: 'RawNode Known Limitations — First Principle Lab',
    description: 'Understand current RawNode evidence gaps, deployment boundaries, compatibility costs, and governed capability-ownership decisions.',
    bodyClass: 'fpl-page fpl-page--rawnode fpl-rawnode-page fpl-rawnode-page--limitations',
    themeColor: '#0a111b',
    rawnodePage: 'limitations',
  }),
});

/**
 * Public RawNode flagship index and register pages.
 *
 * The record registry is immutable and validated during module evaluation.
 * Controller actions perform no request-time discovery, filesystem, database,
 * cache, or network I/O.
 */
export default class RawNodeController extends Controller {
  overview() { return this.page('overview'); }
  architecture() { return this.page('architecture'); }
  primitives() { return this.page('primitives'); }
  capabilities() { return this.page('capabilities'); }
  maturity() { return this.page('maturity'); }
  releases() { return this.page('releases'); }
  evidence() { return this.page('evidence'); }
  benchmarks() { return this.page('benchmarks'); }
  productionValidation() { return this.page('productionValidation'); }
  capabilityGaps() { return this.page('capabilityGaps'); }
  records() { return this.page('records'); }
  governance() { return this.page('governance'); }
  history() { return this.page('history'); }
  security() { return this.page('security'); }
  knownLimitations() { return this.page('limitations'); }

  page(name) {
    const page = RAWNODE_PUBLIC_PAGES[name];
    if (!page) throw new TypeError(`Unknown RawNode public page '${name}'.`);

    const revisionRecords = RAWNODE_RECORD_REGISTRY.revisions();

    return this.viewResult(page.view, {
      ...page,
      section: 'technologies',
      technology: 'rawnode',
      rawnode: RAWNODE_PUBLIC_CATALOGUE,
      primitiveFamilies: RAWNODE_PUBLIC_CATALOGUE.families,
      primitiveCount: RAWNODE_PUBLIC_CATALOGUE.primitiveCount,
      primitiveFamilyCount: RAWNODE_PUBLIC_CATALOGUE.familyCount,
      platformSystems: RAWNODE_PUBLIC_CATALOGUE.platformSystems,
      capabilityAreas: RAWNODE_PUBLIC_CATALOGUE.capabilityAreas,
      maturityStates: RAWNODE_PUBLIC_CATALOGUE.maturityStates,
      recordSummary: RAWNODE_RECORD_REGISTRY.snapshot(),
      primitiveRecords: RAWNODE_RECORD_REGISTRY.all('primitive'),
      releaseRecords: RAWNODE_RECORD_REGISTRY.all('release'),
      benchmarkRecords: RAWNODE_RECORD_REGISTRY.all('benchmark'),
      productionValidationRecords: RAWNODE_RECORD_REGISTRY.all('production-validation'),
      capabilityGapRecords: RAWNODE_RECORD_REGISTRY.all('capability-gap'),
      governanceDecisionRecords: RAWNODE_RECORD_REGISTRY.all('governance-decision'),
      revisionRecords,
      latestRevisions: Object.freeze(revisionRecords.slice(0, 12)),
    });
  }
}
