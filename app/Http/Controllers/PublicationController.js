'use strict';

import Controller from '#routes-http/controller/Controller.js';
import {
  FPL_FEATURED_RESEARCH_LINEAGE,
  FPL_KNOWLEDGE_REGISTRY,
  FPL_KNOWLEDGE_SUMMARY,
} from '#app/Knowledge/Records/FirstPrincipleLabKnowledgeRegistry.js';

export default class PublicationController extends Controller {
  index() {
    return this.viewResult('publications.index', {
      title: 'Publications — First Principle Lab',
      description: 'Read stable, evidence-linked First Principle Lab technical records with authority, revisions, citations, artifacts, limitations, and supersession.',
      bodyClass: 'fpl-page fpl-page--publications',
      themeColor: '#fffdf8',
      section: 'publications',
      publicationPage: 'index',
      knowledgeSummary: FPL_KNOWLEDGE_SUMMARY,
      publications: FPL_KNOWLEDGE_REGISTRY.all('publication'),
      featuredPublication: FPL_FEATURED_RESEARCH_LINEAGE.publication,
    });
  }
}
