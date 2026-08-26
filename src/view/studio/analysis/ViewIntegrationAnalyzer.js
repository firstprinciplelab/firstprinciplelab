'use strict';

import {
  callFirst,
  errorSnapshot,
  redact,
  resolveService,
} from '../support/index.js';

export class ViewIntegrationAnalyzer {
  constructor(app, options = {}) {
    this.app = app;

    this.diagnosticOptions =
      Object.freeze({
        maxDepth:
          Number(options.maxDepth)
          || 10,
        maxEntries:
          Number(options.maxEntries)
          || 128,
        maxArrayItems:
          Number(options.maxArrayItems)
          || 128,
        maxStringBytes:
          Number(options.maxStringBytes)
          || 8_192,
        maxNodes:
          Number(options.maxNodes)
          || 5_000,
        includeStack:
          options.includeStack === true,
      });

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

  async probe(name) {
    const bindings =
      this.integrations[name];

    if (!bindings) {
      return {
        ok: false,
        available: false,
        integration: name,
        error: {
          code:
            'VIEW_INTEGRATION_UNKNOWN',
          message:
            `Unknown View integration [${name}].`,
        },
      };
    }

    for (const binding of bindings) {
      const service =
        resolveService(
          this.app,
          binding,
        );

      if (!service) {
        continue;
      }

      try {
        const snapshot =
          await callFirst(
            [service],
            [
              'health',
              'status',
              'snapshot',
              'diagnostics',
            ],
          );

        return {
          ok: true,
          available: true,
          integration: name,
          binding,
          snapshot:
            redact(
              snapshot
              ?? {
                available: true,
              },
              [],
              '[REDACTED]',
              this.diagnosticOptions,
            ),
        };
      } catch (error) {
        return {
          ok: false,
          available: true,
          integration: name,
          binding,
          error:
            errorSnapshot(
              error,
              this.diagnosticOptions,
            ),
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

  async all() {
    const names =
      Object.keys(
        this.integrations,
      );

    const results =
      await Promise.all(
        names.map(
          async (name) => [
            name,
            await this.probe(name),
          ],
        ),
      );

    return Object.fromEntries(
      results,
    );
  }
}

export default ViewIntegrationAnalyzer;
