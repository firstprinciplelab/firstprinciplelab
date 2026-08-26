'use strict';

import { SdspaPageDefinition } from '#sdspa/studio/index.js';
import ReactiveOverviewModule from "#app/Sdspa/Modules/Reactive/OverviewModule.js";

export default class ReactiveOverview extends SdspaPageDefinition {
  static id = "reactive.overview";
  static version = '1.0.0';
  static path = "/reactive/overview";
  static methods = ['GET'];
  static view = "sdspa.pages.reactive.overview";
  static format = "rnv";
  static layout = "layouts.sdspa.app";
  static target = "#app";
  static layoutTarget = "#rn-layout";
  static middleware = ['web'];
  static assets = [];
  static modules = [
    ReactiveOverviewModule,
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
    title: { type: 'string', required: false, maxBytes: 256, default: "Overview" },
    content: { type: 'string', required: false, maxBytes: 1_048_576, default: '' },
  };

  static async data({ request, params, signal }) {
    signal?.throwIfAborted?.();

    return {
      title: "Overview",
      content: '',
      params,
      requestId: request?.id || request?.requestId || null,
    };
  }

  static title({ data }) {
    return data?.title || "Overview";
  }
}
