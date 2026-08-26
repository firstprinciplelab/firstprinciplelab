'use strict';

import fs from 'node:fs/promises';
import path from 'node:path';

import {
  resolveInside,
} from '../support/index.js';

export class ViewMarkdownAnalyzer {
  constructor(options = {}) {
    this.root =
      path.resolve(
        options.root
        || process.cwd(),
      );
  }

  async analyze({
    sources = [],
  } = {}) {
    const issues = [];
    const documents = [];

    for (
      const source
      of sources.filter(
        (entry) => (
          entry.format === 'markdown'
        ),
      )
    ) {
      const content =
        await fs.readFile(
          resolveInside(
            this.root,
            source.path,
            'Markdown view source',
          ),
          'utf8',
        );

      const fences =
        (content.match(/^```/gm) || [])
          .length;

      if (fences % 2 !== 0) {
        issues.push({
          code:
            'VIEW_MARKDOWN_FENCE_UNBALANCED',

          severity:
            'error',

          view:
            source.name,

          message:
            'Markdown code fences are unbalanced.',
        });
      }

      const hasFrontMatter =
        content.startsWith('---\n');

      const headings =
        [...content.matchAll(
          /^(#{1,6})\s+(.+)$/gm,
        )]
          .map(
            (match) => ({
              depth:
                match[1].length,

              title:
                match[2].trim(),
            }),
          );

      documents.push({
        view:
          source.name,

        hasFrontMatter,

        headings:
          headings.length,

        fences:
          Math.floor(
            fences / 2,
          ),
      });
    }

    return {
      documents,
      issues,
    };
  }
}

export default ViewMarkdownAnalyzer;
