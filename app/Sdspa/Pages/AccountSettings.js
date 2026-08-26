'use strict';

// app/Sdspa/Pages/AccountSettings.js

import { SdspaPageDefinition } from '#sdspa/studio/index.js';

import AccountSettingsModule
  from '#app/Sdspa/Modules/AccountSettingsModule.js';

export default class AccountSettings extends SdspaPageDefinition {
  static id = 'account-settings';
  static version = '1.0.0';
  static path = '/account-settings';
  static methods = ['GET'];
  static view = 'sdspa.pages.account-settings';
  static format = 'markdown';
  static layout = 'layouts.sdspa.app';
  static target = '#app';
  static layoutTarget = '#rn-layout';
  static middleware = ['web'];
  static assets = [];
  // static modules = ['account-settings'];
  static modules = [
  AccountSettingsModule,
];

  static regions = [];
  static morph = true;
  static preserveScroll = true;
  static titleStrategy = 'server';
  static cache = { enabled: true, private: false, ttlMs: 30000 };
  static prefetch = { enabled: true, mode: 'intent' };
  static security = { sameOrigin: true, allowInlineScripts: false, allowedModulePrefixes: ['#', '/assets/js/'] };
  static variables = {
    title: { type: 'string', required: false, maxBytes: 256, default: 'AccountSettings' },
    content: { type: 'string', required: false, maxBytes: 1048576, default: '' },
  };

  static async data({ app, request, params, signal }) {
    signal?.throwIfAborted?.();
    return { title: 'AccountSettings', content: '', params, requestId: request?.id || null };
  }

  static title({ data }) { return data?.title || 'AccountSettings'; }
}
