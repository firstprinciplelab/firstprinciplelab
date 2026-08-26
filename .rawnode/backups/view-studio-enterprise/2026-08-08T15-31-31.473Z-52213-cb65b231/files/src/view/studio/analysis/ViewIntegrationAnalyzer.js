'use strict';

import {
  redact,
  resolveService,
} from '../support/index.js';

export class ViewIntegrationAnalyzer {
  constructor(app) {
    this.app = app;

    this.integrations =
      Object.freeze({
        sdspa: [
          'sdspa',
          'sdspa.manager',
        ],
        live: [
          'live',
          'live.manager',
        ],
        reactive: [
          'reactive',
          'reactive.manager',
        ],
        editor: [
          'editor',
          'editor.manager',
        ],
        highlighter: [
          'code-highlighter',
          'codeHighlighter',
          'highlighter',
        ],
        cache: [
          'cache',
          'view.cache',
        ],
        events: [
          'events',
          'event.dispatcher',
        ],
        security: [
          'security',
          'security.manager',
        ],
        fs: [
          'fs',
          'rnfs',
          'storage',
        ],
        importmap: [
          'importmap',
          'view.importmap',
        ],
      });
  }

  probe(name) {
    const bindings =
      this.integrations[name];

    if (!bindings) {
      return {
        ok: false,
        available: false,
        integration: name,
      };
    }

    for (const binding of bindings) {
      const service =
        resolveService(
          this.app,
          binding,
        );

      if (service) {
        let snapshot = null;

        try {
          snapshot =
            service.health?.()
            || service.status?.()
            || service.snapshot?.()
            || {
              available: true,
            };
        } catch (error) {
          return {
            ok: false,
            available: true,
            integration: name,
            binding,
            error: {
              name:
                error?.name
                || 'Error',

              code:
                error?.code
                || null,

              message:
                error?.message
                || String(error),
            },
          };
        }

        return {
          ok: true,
          available: true,
          integration: name,
          binding,
          snapshot:
            redact(snapshot),
        };
      }
    }

    return {
      ok: true,
      available: false,
      integration: name,
      bindings,
    };
  }

  all() {
    return Object.fromEntries(
      Object.keys(
        this.integrations,
      )
        .map(
          (name) => [
            name,
            this.probe(name),
          ],
        ),
    );
  }
}

export default ViewIntegrationAnalyzer;
