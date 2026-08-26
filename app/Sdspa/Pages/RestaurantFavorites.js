'use strict';

import { SdspaPageDefinition } from '#sdspa/studio/index.js';
import RestaurantFavoritesModule from "#app/Sdspa/Modules/RestaurantFavoritesModule.js";

export default class RestaurantFavorites extends SdspaPageDefinition {
  static id = "restaurant-favorites";
  static version = '1.0.0';
  static path = "/restaurants/favorites";
  static methods = ['GET'];
  static view = "sdspa.pages.restaurant-favorites";
  static format = "rnv";
  static layout = "layouts.sdspa.docs";
  static target = "#app";
  static layoutTarget = "#rn-docs-layout";
  static middleware = ['web'];
  static assets = [];
  static modules = [
    RestaurantFavoritesModule,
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
    title: { type: 'string', required: false, maxBytes: 256, default: "Restaurant Favorites" },
    content: { type: 'string', required: false, maxBytes: 1_048_576, default: '' },
  };

  static async data({ request, params, signal }) {
    signal?.throwIfAborted?.();

    return {
      title: "Restaurant Favorites",
      content: '',
      params,
      requestId: request?.id || request?.requestId || null,
    };
  }

  static title({ data }) {
    return data?.title || "Restaurant Favorites";
  }
}
