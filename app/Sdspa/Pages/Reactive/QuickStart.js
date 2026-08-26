'use strict';

import { SdspaPageDefinition } from '#sdspa/studio/index.js';
import ReactiveQuickStartModule from "#app/Sdspa/Modules/Reactive/QuickStartModule.js";

export default class ReactiveQuickStart extends SdspaPageDefinition {
  static id = "reactive.quick-start";
  static version = '1.0.0';
  static path = "/reactive/quick-start";
  static methods = ['GET'];
  static view = "sdspa.pages.reactive.quick-start";
  static format = "rnv";
  static layout = "layouts.sdspa.app";
  static target = "#app";
  static layoutTarget = "#rn-layout";
  static middleware = ['web'];
  static assets = [];
  static modules = [
    ReactiveQuickStartModule,
  ];
  static regions = [];
  static morph = true;
  static preserveScroll = true;
  static titleStrategy = 'server';
  static cache = { enabled: true, private: false, ttlMs: 30_000 };
  static prefetch = { enabled: true, mode: 'intent' };
  static security = {
    sameOrigin: true,
    allowInlineScripts: false,
    allowedModulePrefixes: ['#', '/assets/js/'],
  };
  static variables = {
    title: { type: 'string', required: false, maxBytes: 256, default: "Quick Start" },
    content: { type: 'string', required: false, maxBytes: 1_048_576, default: '' },
  };

  static async data({ request, params, signal }) {
    signal?.throwIfAborted?.();

    return {
      title: "Quick Start",
      content: '',
      params,
      requestId: request?.id || request?.requestId || null,
    };
  }

  static title({ data }) {
    return data?.title || "Quick Start";
  }
}
