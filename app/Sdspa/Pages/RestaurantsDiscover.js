'use strict';

import { SdspaPageDefinition } from '#sdspa/studio/index.js';
import RestaurantsDiscoverModule from "#app/Sdspa/Modules/RestaurantsDiscoverModule.js";

export default class RestaurantsDiscover extends SdspaPageDefinition {
  static id = "restaurants-discover";
  static version = '1.0.0';
  static path = "/restaurants-discover";
  static methods = ['GET'];
  static view = "sdspa.pages.restaurants-discover";
  static format = "rnv";
  static layout = "layouts.sdspa.app";
  static target = "#app";
  static layoutTarget = "#rn-layout";
  static middleware = ['web'];
  static assets = [];
  static modules = [
    RestaurantsDiscoverModule,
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
    title: { type: 'string', required: false, maxBytes: 256, default: "Restaurants Discover" },
    content: { type: 'string', required: false, maxBytes: 1_048_576, default: '' },
  };

  static async data({ request, params, signal }) {
    signal?.throwIfAborted?.();

    return {
      title: "Restaurants Discover",
      content: '',
      params,
      requestId: request?.id || request?.requestId || null,
    };
  }

  static title({ data }) {
    return data?.title || "Restaurants Discover";
  }
}
