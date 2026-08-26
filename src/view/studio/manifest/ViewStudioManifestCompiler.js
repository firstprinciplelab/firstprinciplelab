'use strict';

import {
  redact,
  sha256,
  stableStringify,
} from '../support/index.js';

function serializeDefinition(
  definition,
) {
  const output = {
    ...definition,
  };

  delete output.class;

  if (output.variables) {
    output.variables =
      Object.fromEntries(
        Object.entries(
          output.variables,
        )
          .map(
            ([name, rule]) => [
              name,
              typeof rule?.toJSON
              === 'function'
                ? rule.toJSON()
                : redact(rule),
            ],
          ),
      );
  }

  if (output.props) {
    output.props =
      Object.fromEntries(
        Object.entries(
          output.props,
        )
          .map(
            ([name, rule]) => [
              name,
              typeof rule?.toJSON
              === 'function'
                ? rule.toJSON()
                : redact(rule),
            ],
          ),
      );
  }

  if (output.state) {
    output.state = {
      keys:
        Object.keys(
          output.state,
        ).sort(),
    };
  }

  if (output.expected) {
    output.expected = {
      keys:
        Object.keys(
          output.expected,
        ).sort(),
    };
  }

  return redact(output);
}

export class ViewStudioManifestCompiler {
  constructor(options = {}) {
    this.registry =
      options.registry;

    this.sourceDiscovery =
      options.sourceDiscovery;

    this.analyzers =
      options.analyzers || [];

    this.maxBytes =
      Math.max(
        1,
        Number(options.maxBytes)
          || 16 * 1024 * 1024,
      );
  }

  async compile(context = {}) {
    const discovered =
      await this.sourceDiscovery
        .discover();

    const issues = [
      ...discovered.issues,
    ];

    const analyses =
      Object.create(null);

    for (const analyzer of this.analyzers) {
      const result =
        await analyzer.analyze?.({
          registry:
            this.registry,

          sources:
            discovered.sources,

          context,
        })
        ?? analyzer.analyze?.(
          this.registry,
          {
            sources:
              discovered.sources,

            context,
          },
        )
        ?? {};

      const name =
        analyzer.id
        || analyzer.constructor?.name
        || 'analysis';

      analyses[name] =
        result;

      issues.push(
        ...(result?.issues || []),
      );
    }

    const stable = {
      schemaVersion: 1,
      studioVersion: '1.0.2',

      environment:
        String(
          context.environment
          || process.env.APP_ENV
          || process.env.NODE_ENV
          || 'development',
        ),

      profile:
        String(
          context.profile
          || 'enterprise',
        ),

      definitions:
        this.registry.all()
          .map(
            serializeDefinition,
          ),

      sources:
        discovered.sources,

      analyses,

      issues:
        issues.map(
          (issue) => (
            redact(issue)
          ),
        ),
    };

    const buildId =
      sha256(
        stableStringify(stable),
      );

    const manifest = {
      ...stable,
      buildId,
    };

    const bytes =
      Buffer.byteLength(
        stableStringify(manifest),
      );

    if (bytes > this.maxBytes) {
      throw new RangeError(
        `View Studio manifest exceeds ${this.maxBytes} bytes.`,
      );
    }

    return Object.freeze({
      ...manifest,
      bytes,
    });
  }
}

export default ViewStudioManifestCompiler;
