'use strict';

import { SdspaPageDefinition } from '#sdspa/studio/index.js';
import RestaurantReservationsModule from "#app/Sdspa/Modules/RestaurantReservationsModule.js";

export default class RestaurantReservations extends SdspaPageDefinition {
  static id = "restaurant-reservations";
  static version = '1.0.0';
  static path = "/restaurants/reservations";
  static methods = ['GET'];
  static view = "sdspa.pages.restaurant-reservations";
  static format = "rnv";
  static layout = "layouts.sdspa.docs";
  static target = "#app";
  static layoutTarget = "#rn-docs-layout";
  static middleware = ['web'];
  static assets = [];
  static modules = [
    RestaurantReservationsModule,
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
    title: { type: 'string', required: false, maxBytes: 256, default: "Restaurant Reservations" },
    content: { type: 'string', required: false, maxBytes: 1_048_576, default: '' },
  };

  static async data({ request, params, signal }) {
    signal?.throwIfAborted?.();

    return {
      title: "Restaurant Reservations",
      content: '',
      params,
      requestId: request?.id || request?.requestId || null,
    };
  }

  static title({ data }) {
    return data?.title || "Restaurant Reservations";
  }
}
