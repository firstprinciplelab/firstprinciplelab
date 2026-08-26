'use strict';

import fs from 'node:fs/promises';
import path from 'node:path';

import {
  resolveInside,
} from '../support/index.js';

const DEPENDENCY_PATTERNS =
  Object.freeze([
    {
      kind: 'layout',
      regex:
        /@(?:extends|layout)\s*\(\s*['"]([^'"]+)['"]/g,
    },
    {
      kind: 'include',
      regex:
        /@include\s*\(\s*['"]([^'"]+)['"]/g,
    },
    {
      kind: 'component',
      regex:
        /@component\s*\(\s*['"]([^'"]+)['"]/g,
    },
    {
      kind: 'render',
      regex:
        /(?:view|render)\s*\(\s*['"]([^'"]+)['"]/g,
    },
  ]);

export class ViewSourceAnalyzer {
  constructor(options = {}) {
    this.root =
      path.resolve(
        options.root
        || process.cwd(),
      );

    this.maxBytes =
      Math.max(
        1,
        Number(options.maxBytes)
          || 8 * 1024 * 1024,
      );
  }

  async analyze({
    sources = [],
  } = {}) {
    const graph =
      Object.create(null);

    const issues = [];

    for (const source of sources) {
      const file =
        resolveInside(
          this.root,
          source.path,
          'View source',
        );

      let content;

      try {
        content =
          await fs.readFile(
            file,
            'utf8',
          );
      } catch (error) {
        issues.push({
          code:
            'VIEW_SOURCE_READ_FAILED',

          severity:
            'error',

          view:
            source.name,

          file:
            source.path,

          message:
            error?.message
            || String(error),
        });

        continue;
      }

      if (
        Buffer.byteLength(content)
        > this.maxBytes
      ) {
        issues.push({
          code:
            'VIEW_SOURCE_ANALYSIS_LIMIT',

          severity:
            'error',

          view:
            source.name,

          message:
            `View source [${source.name}] exceeds analysis limit.`,
        });

        continue;
      }

      const dependencies = [];

      for (
        const pattern
        of DEPENDENCY_PATTERNS
      ) {
        pattern.regex.lastIndex = 0;

        for (
          const match
          of content.matchAll(
            pattern.regex,
          )
        ) {
          dependencies.push({
            kind:
              pattern.kind,

            target:
              match[1],
          });
        }
      }

      graph[source.name] =
        dependencies;
    }

    return {
      graph,
      issues,
    };
  }
}

export default ViewSourceAnalyzer;
