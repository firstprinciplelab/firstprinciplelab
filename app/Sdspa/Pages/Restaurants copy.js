'use strict';

// import { SdspaPageDefinition } from '#sdspa/studio/index.js';
// import RestaurantsModule from "#app/Sdspa/Modules/RestaurantsModule.js";

import {SdspaPageDefinition} from '#sdspa/studio/index.js';

import RestaurantsModule from '#app/Sdspa/Modules/RestaurantsModule.js';

import {createRestaurantsSidebar} from '#app/Sdspa/Navigation/RestaurantsSidebar.js';

export default class Restaurants extends SdspaPageDefinition {
  static id = "restaurants";
  static version = '1.0.0';
  static path = "/restaurants";
  static methods = ['GET'];
  static view = "sdspa.pages.restaurants";
  static format = "rnv";

  // static layout = "layouts.sdspa.app";
  // static target = "#app";
  // static layoutTarget = "#rn-layout";
  static layout =
  'layouts.sdspa.docs';

static target =
  '#app';

static layoutTarget =
  '#rn-docs-layout';

  static middleware = ['web'];
  static assets = [];
  static modules = [RestaurantsModule];
  // static regions = [];
  static regions = [
  '#layout-menu',
];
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
    title: { type: 'string', required: false, maxBytes: 256, default: "Restaurants" },
    content: { type: 'string', required: false, maxBytes: 1_048_576, default: '' },
  };

  // static async data({ request, params, signal }) {
  //   signal?.throwIfAborted?.();

  //   return {
  //     title: "Restaurants",
  //     content: '',
  //     params,
  //     requestId: request?.id || request?.requestId || null,
  //   };
  // }

  static async data({
  request,
  params,
  signal,
}) {
  signal?.throwIfAborted?.();

  let currentPath =
    '/restaurants';

  try {
    currentPath =
      new URL(
        String(
          request?.url
          || '/restaurants',
        ),
        'http://rawnode.local',
      ).pathname;
  } catch {
    currentPath =
      '/restaurants';
  }

  return {
    title:
      'Restaurants',

    content:
      '',

    params,

    requestId:
      request?.id
      || request?.requestId
      || null,

    /*
     * Documentation-layout data.
     */
    docsVersion:
      '1.x',

    docsBase:
      '/restaurants',

    docsBasePath:
      '/restaurants',

    docsCurrentPath:
      currentPath,

    docsCurrentDocKey:
      'restaurants',

    docsNavTree:
      createRestaurantsSidebar(),
  };
}

  static title({ data }) {
    return data?.title || "Restaurants";
  }
}
