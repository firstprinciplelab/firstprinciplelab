'use strict';

import Controller from '#routes-http/controller/Controller.js';
import RAWNODE_PUBLIC_CATALOGUE from '#app/Technologies/RawNode/RawNodePublicCatalogue.js';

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
    description: 'Explore the canonical RawNode primitive catalogue: 37 source-verified modules organized into seven architectural families.',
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
    description: 'Learn how RawNode release records will preserve version, source revision, compatibility, evidence, security, limitations, and rollback authority.',
    bodyClass: 'fpl-page fpl-page--rawnode fpl-rawnode-page fpl-rawnode-page--releases',
    themeColor: '#0a111b',
    rawnodePage: 'releases',
  }),
  evidence: Object.freeze({
    view: 'technologies.rawnode.evidence',
    title: 'RawNode Evidence — First Principle Lab',
    description: 'Review the evidence standard for RawNode source claims, tests, benchmarks, production validation, findings, and comparative engineering.',
    bodyClass: 'fpl-page fpl-page--rawnode fpl-rawnode-page fpl-rawnode-page--evidence',
    themeColor: '#0a111b',
    rawnodePage: 'evidence',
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
    description: 'Understand the current public limitations, evidence gaps, deployment boundaries, compatibility costs, and unresolved RawNode classification work.',
    bodyClass: 'fpl-page fpl-page--rawnode fpl-rawnode-page fpl-rawnode-page--limitations',
    themeColor: '#0a111b',
    rawnodePage: 'limitations',
  }),
});

/**
 * Public RawNode flagship experience.
 *
 * This controller performs no request-time I/O. The canonical primitive
 * catalogue is validated once during module evaluation and projected as frozen
 * public data for deterministic server rendering.
 */
export default class RawNodeController extends Controller {
  overview() {
    return this.page('overview');
  }

  architecture() {
    return this.page('architecture');
  }

  primitives() {
    return this.page('primitives');
  }

  capabilities() {
    return this.page('capabilities');
  }

  maturity() {
    return this.page('maturity');
  }

  releases() {
    return this.page('releases');
  }

  evidence() {
    return this.page('evidence');
  }

  security() {
    return this.page('security');
  }

  knownLimitations() {
    return this.page('limitations');
  }

  page(name) {
    const page = RAWNODE_PUBLIC_PAGES[name];
    if (!page) throw new TypeError(`Unknown RawNode public page '${name}'.`);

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
    });
  }
}
