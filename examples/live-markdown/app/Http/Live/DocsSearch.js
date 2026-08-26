'use strict';

import { LiveComponent, action } from '#live';

const DOCUMENTS = Object.freeze([
  { title: 'Live Components', href: '/docs/live/components', summary: 'Build signed server-authoritative components.' },
  { title: 'Markdown Views', href: '/docs/live/markdown', summary: 'Render canonical RawNode View Markdown inside Live.' },
  { title: 'SDSPA Navigation', href: '/docs/live/sdspa', summary: 'Navigate without a full document reload.' },
  { title: 'RawSocketClient', href: '/docs/ws/client', summary: 'Own the canonical realtime browser connection.' },
]);

export default class DocsSearch extends LiveComponent {
  static key = 'docs-search';
  static view = {
    name: 'live.docs-search',
    format: 'docs',
    trust: 'application',
    options: {
      layout: 'layouts.live.spa',
      toc: false,
      components: true,
      pageModules: ['/assets/js/pages/docs.js'],
      sdspaRegions: ['#layout-menu'],
      morph: true,
      title: 'RawNode Live Documentation Search',
    },
  };
  static explicitActions = true;
  static actions = {
    search: action(),
    clear: action(),
  };
  static syncAllow = ['query'];

  async mount(props = {}) {
    await super.mount({
      query: String(props.query || '').slice(0, 120),
      results: DOCUMENTS,
      searched: false,
    });
  }

  search() {
    const query = String(this.state.query || '').trim().toLowerCase().slice(0, 120);
    this.state.results = query
      ? DOCUMENTS.filter((entry) => `${entry.title} ${entry.summary}`.toLowerCase().includes(query)).slice(0, 20)
      : DOCUMENTS;
    this.state.searched = true;
  }

  clear() {
    this.state.query = '';
    this.state.results = DOCUMENTS;
    this.state.searched = false;
  }
}
