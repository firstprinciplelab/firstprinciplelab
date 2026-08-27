'use strict';

import Controller from '#routes-http/controller/Controller.js';

/**
 * Canonical metadata for the six public institutional sections.
 *
 * HTTP metadata remains centralized here while every RNV view owns a distinct
 * semantic composition. The controller retains no mutable request state, so a
 * route-level controller instance is safe for RawNode to reuse.
 */
export const PUBLIC_SECTION_PAGES = Object.freeze({
  research: Object.freeze({
    view: 'research.index',
    title: 'Research — First Principle Lab',
    description: 'Explore how First Principle Lab moves from technical questions to evidence, findings, technology inputs, and durable institutional knowledge.',
    bodyClass: 'fpl-page fpl-page--research',
    themeColor: '#f4f1e9',
    section: 'research',
  }),
  technologies: Object.freeze({
    view: 'technologies.index',
    title: 'Technologies — First Principle Lab',
    description: 'Explore the First Principle Lab technology portfolio, led by RawNode and supported by distinct RawRust and RawPress technology families.',
    bodyClass: 'fpl-page fpl-page--technologies',
    themeColor: '#0c1420',
    section: 'technologies',
  }),
  publications: Object.freeze({
    view: 'publications.index',
    title: 'Publications — First Principle Lab',
    description: 'Learn how First Principle Lab preserves authoritative technical work through review, evidence, stable identifiers, revisions, citations, and supersession.',
    bodyClass: 'fpl-page fpl-page--publications',
    themeColor: '#fffdf8',
    section: 'publications',
  }),
  academy: Object.freeze({
    view: 'academy.index',
    title: 'Academy — First Principle Lab',
    description: 'First Principle Lab Academy is the disciplined-builder mission for learning technical fundamentals, laboratories, projects, and production practice.',
    bodyClass: 'fpl-page fpl-page--academy',
    themeColor: '#f4f1e9',
    section: 'academy',
  }),
  community: Object.freeze({
    view: 'community.index',
    title: 'Community — First Principle Lab',
    description: 'First Principle Lab Community widens access to technical curiosity, participation, mentorship, reproducibility, and contribution.',
    bodyClass: 'fpl-page fpl-page--community',
    themeColor: '#eef4f0',
    section: 'community',
  }),
  studio: Object.freeze({
    view: 'studio.index',
    title: 'Studio — First Principle Lab',
    description: 'First Principle Lab Studio applies disciplined architecture and production engineering while protecting client interests, confidentiality, and evidence integrity.',
    bodyClass: 'fpl-page fpl-page--studio',
    themeColor: '#0c397f',
    section: 'studio',
  }),
});

export default class PublicSiteController extends Controller {
  home() {
    return this.viewResult('index');
  }

  research() {
    return this.section('research');
  }

  technologies() {
    return this.section('technologies');
  }

  publications() {
    return this.section('publications');
  }

  academy() {
    return this.section('academy');
  }

  community() {
    return this.section('community');
  }

  studio() {
    return this.section('studio');
  }

  /**
   * Temporary 302 bridges keep existing homepage links useful until dedicated
   * RawNode, RawRust, and RawPress public records replace these mappings.
   */
  rawnode() {
    return this.redirectResult('/technologies#rawnode', 302);
  }

  rawnodeArchitecture() {
    return this.redirectResult('/technologies#technology-standards', 302);
  }

  rawrust() {
    return this.redirectResult('/technologies#rawrust', 302);
  }

  rawpress() {
    return this.redirectResult('/technologies#rawpress', 302);
  }

  notFound(req, _res, next) {
    const accept = String(req?.headers?.accept || '');
    if (!accept.includes('text/html')) return next();

    return this.viewResult('errors.404', {
      title: 'Page Not Found — First Principle Lab',
      description: 'The requested First Principle Lab page could not be found.',
      bodyClass: 'fpl-page fpl-page--not-found',
      robots: 'noindex, follow',
      themeColor: '#f4f1e9',
    }, 404);
  }

  section(name) {
    const page = PUBLIC_SECTION_PAGES[name];
    if (!page) throw new TypeError(`Unknown public section '${name}'.`);
    return this.viewResult(page.view, page);
  }
}