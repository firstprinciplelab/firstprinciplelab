'use strict';

import { LiveComponent, action, prop } from '#live';
import { getDocsRuntime } from '../../../Services/Docs/DocsRuntime.js';

export default class DocsSearch extends LiveComponent {
  static key = 'docs-search';
  static view = 'live.docs.search';
  static explicitActions = true;
  static props = {
    version: prop('string').default('1.x').maxBytes(32),
    maxResults: prop('integer').default(12).coerce().validate((value) => value >= 1 && value <= 20),
  };
  static actions = {
    search: action(),
    clear: action(),
    cancel: action(),
  };
  static syncAllow = ['query'];
  static syncMaxFields = 1;
  static syncMaxDepth = 1;
  static syncMaxValueBytes = 256;

  async mount(props = {}) {
    await super.mount({
      query: '',
      results: [],
      resultsHtml: '<p class="text-body-secondary mb-0">Search titles, descriptions, modules, and concepts.</p>',
      searched: false,
      requestSequence: 0,
      canceledSequence: 0,
    });
  }

  async search() {
    const sequence = ++this.state.requestSequence;
    const runtime = await getDocsRuntime({ root: this.app?.rootPath || process.cwd() }).ready();
    const query = String(this.state.query || '').trim().slice(0, 120);
    const results = runtime.search.search(query, { limit: this.props.maxResults || 12 });
    if (sequence <= this.state.canceledSequence) return false;
    this.state.results = results;
    this.state.resultsHtml = runtime.search.renderResults(results);
    this.state.searched = true;
    this.emit('docs:search-completed', { query, count: results.length });
    return true;
  }

  clear() {
    this.state.query = '';
    this.state.results = [];
    this.state.resultsHtml = '<p class="text-body-secondary mb-0">Search titles, descriptions, modules, and concepts.</p>';
    this.state.searched = false;
  }

  cancel() {
    this.state.canceledSequence = this.state.requestSequence;
    this.emit('docs:search-canceled', { sequence: this.state.requestSequence });
  }
}
