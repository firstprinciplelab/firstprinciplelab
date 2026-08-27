'use strict';

import Controller from '#routes-http/controller/Controller.js';
import {
  FPL_FEATURED_RESEARCH_LINEAGE,
  FPL_KNOWLEDGE_REGISTRY,
  FPL_KNOWLEDGE_SUMMARY,
} from '#app/Knowledge/Records/FirstPrincipleLabKnowledgeRegistry.js';

export default class ResearchController extends Controller {
  index() {
    return this.viewResult('research.index', {
      title: 'Research — First Principle Lab',
      description: 'Explore how First Principle Lab moves from technical questions to evidence, findings, technology inputs, production validation, and durable publications.',
      bodyClass: 'fpl-page fpl-page--research',
      themeColor: '#f4f1e9',
      section: 'research',
      researchPage: 'overview',
      knowledgeSummary: FPL_KNOWLEDGE_SUMMARY,
      lineage: FPL_FEATURED_RESEARCH_LINEAGE,
      projects: FPL_KNOWLEDGE_REGISTRY.all('research-project'),
    });
  }

  projects() {
    return this.viewResult('research.projects.index', {
      title: 'Research Projects — First Principle Lab',
      description: 'Browse stable First Principle Lab research-project records and their questions, investigations, evidence, findings, production validation, publications, and revisions.',
      bodyClass: 'fpl-page fpl-page--research fpl-page--research-catalogue',
      themeColor: '#f4f1e9',
      section: 'research',
      researchPage: 'projects',
      knowledgeSummary: FPL_KNOWLEDGE_SUMMARY,
      projects: FPL_KNOWLEDGE_REGISTRY.all('research-project'),
      lineage: FPL_FEATURED_RESEARCH_LINEAGE,
    });
  }
}
