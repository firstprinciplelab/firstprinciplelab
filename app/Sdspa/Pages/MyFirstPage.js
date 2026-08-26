'use strict';
// app/Sdspa/Pages/MyFirstPage.js
import { SdspaPageDefinition } from '#sdspa/studio/index.js';

import MyFirstPageModule from '#app/Sdspa/Modules/MyFirstPageModule.js';

export default class MyFirstPage extends SdspaPageDefinition {
  static id = 'my-first-page';
  static version = '1.0.0';
  static path = '/my-first-page';
  static methods = ['GET'];
  static view = 'sdspa.pages.my-first-page';
  static format = 'rnv';
  static layout = 'layouts.sdspa.app';
  static target = '#app';
  static layoutTarget = '#rn-layout';
  // static layoutTarget = '#rn-docs-layout';
  static middleware = ['web'];
  static assets = [];
  static modules = [MyFirstPageModule];
  static regions = [];
  static morph = true;
  static preserveScroll = true;
  static titleStrategy = 'server';
  static cache = { enabled: true, private: false, ttlMs: 30000 };
  static prefetch = { enabled: true, mode: 'intent' };
  static security = { sameOrigin: true, allowInlineScripts: false, allowedModulePrefixes: ['#', '/assets/js/'] };
  static variables = {
    title: { type: 'string', required: false, maxBytes: 256, default: 'MyFirstPage' },
    content: { type: 'string', required: false, maxBytes: 1048576, default: '' },
  };

  static async data({ app, request, params, signal }) {
    signal?.throwIfAborted?.();
    return { title: 'MyFirstPage', content: '', params, requestId: request?.id || null };
  }

  static title({ data }) { return data?.title || 'MyFirstPage'; }
}
