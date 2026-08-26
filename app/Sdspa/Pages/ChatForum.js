'use strict';

import { SdspaPageDefinition } from '#sdspa/studio/index.js';
import ChatForumModule from "#app/Sdspa/Modules/ChatForumModule.js";

export default class ChatForum extends SdspaPageDefinition {
  static id = "chat-forum";
  static version = '1.0.0';
  static path = "/chat-forum";
  static methods = ['GET'];
  static view = "sdspa.pages.chat-forum";
  static format = "rnv";
  static layout = "layouts.sdspa.app";
  static target = "#app";
  static layoutTarget = "#rn-layout";
  static middleware = ['web'];
  static assets = [];
  static modules = [
    ChatForumModule,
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
    title: { type: 'string', required: false, maxBytes: 256, default: "Chat Forum" },
    content: { type: 'string', required: false, maxBytes: 1_048_576, default: '' },
  };

  static async data({ request, params, signal }) {
    signal?.throwIfAborted?.();

    return {
      title: "Chat Forum",
      content: '',
      params,
      requestId: request?.id || request?.requestId || null,
    };
  }

  static title({ data }) {
    return data?.title || "Chat Forum";
  }
}
