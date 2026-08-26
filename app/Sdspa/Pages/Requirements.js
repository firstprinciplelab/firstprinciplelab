'use strict';

import { SdspaPageDefinition } from '#sdspa/studio/index.js';
import RequirementsModule from "#app/Sdspa/Modules/RequirementsModule.js";

export default class Requirements extends SdspaPageDefinition {
  static id = "requirements";
  static version = '1.0.0';
  static path = "/docs/1.x/requirements";
  static methods = ['GET'];
  static view = "docs.requirements";
  static format = "markdown";
  static layout = "layouts.docs";
  static target = "#app";
  static layoutTarget = "#rn-layout";
  static middleware = ['web'];
  static assets = [];
  static modules = [
    RequirementsModule,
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
    title: { type: 'string', required: false, maxBytes: 256, default: "Requirements" },
    content: { type: 'string', required: false, maxBytes: 1_048_576, default: '' },
  };

  static async data({ request, params, signal }) {
    signal?.throwIfAborted?.();

    return {
      title: "Requirements",
      content: '',
      params,
      requestId: request?.id || request?.requestId || null,
    };
  }

  static title({ data }) {
    return data?.title || "Requirements";
  }
}
