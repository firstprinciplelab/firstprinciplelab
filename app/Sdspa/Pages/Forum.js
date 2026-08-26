'use strict';

import { SdspaPageDefinition } from '#sdspa/studio/index.js';

export default class Forum extends SdspaPageDefinition {
  static id = 'forum';
  static version = '1.0.0';
  static path = '/forum';
  static methods = ['GET'];
  static view = 'sdspa.pages.forum';
  static format = 'rnv';
  static layout = 'layouts.sdspa.app';
  static target = '#app';
  static layoutTarget = '#rn-layout';
  static middleware = ['web'];
  static assets = [];
  static modules =  ['forum'];
  static regions = [];
  static morph = true;
  static preserveScroll = true;
  static titleStrategy = 'server';
  static cache = { enabled: true, private: false, ttlMs: 30000 };
  static prefetch = { enabled: true, mode: 'intent' };
  static security = { sameOrigin: true, allowInlineScripts: false, allowedModulePrefixes: ['#', '/assets/js/'] };
  static variables = {
    title: { type: 'string', required: false, maxBytes: 256, default: 'Forum' },
    content: { type: 'string', required: false, maxBytes: 1048576, default: '' },
  };

  static async data({ app, request, params, signal }) {
    signal?.throwIfAborted?.();
    return { title: 'Forum', content: '', params, requestId: request?.id || null };
  }

  static title({ data }) { return data?.title || 'Forum'; }
}
