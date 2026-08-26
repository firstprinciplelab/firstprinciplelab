'use strict';

import { SdspaPageDefinition } from '#sdspa/studio/index.js';

export default class RawnodeReactiveHomePage extends SdspaPageDefinition {
  static id = 'rawnode-reactive.home';
  static version = '1.0.0';
  static path = '/rawnode-reactive';
  static methods = ['GET'];
  static view = 'sdspa.pages.rawnode-reactive-home';
  static format = 'rnv';
  static layout = 'layouts.sdspa.rawnode-reactive';
  static target = '#app';
  static layoutTarget = '#rn-layout';
  static middleware = ['web'];
  static assets = [];
  static modules = ['rawnode-reactive-home-page'];
  static regions = [];
  static morph = true;
  static preserveScroll = true;
  static titleStrategy = 'server';
  static cache = { enabled: true, private: false, ttlMs: 30000 };
  static prefetch = { enabled: true, mode: 'intent' };
  static security = { sameOrigin: true, allowInlineScripts: false, allowedModulePrefixes: ['#', '/assets/js/'] };
  static variables = {
    title: { type: 'string', required: false, maxBytes: 256, default: 'RawnodeReactiveHomePage' },
    content: { type: 'string', required: false, maxBytes: 1048576, default: '' },
  };

  static async data({ app, request, params, signal }) {
    signal?.throwIfAborted?.();
    return { title: 'RawnodeReactiveHomePage', content: '', params, requestId: request?.id || null };
  }

  static title({ data }) { return data?.title || 'RawnodeReactiveHomePage'; }
}
