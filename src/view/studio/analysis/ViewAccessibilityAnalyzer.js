'use strict';

import fs from 'node:fs/promises';
import path from 'node:path';

import {
  resolveInside,
} from '../support/index.js';

export class ViewAccessibilityAnalyzer {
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

    for (const source of sources) {
      const content =
        await fs.readFile(
          resolveInside(
            this.root,
            source.path,
            'View accessibility source',
          ),
          'utf8',
        );

      const imagePattern =
        /<img\b([^>]*)>/gi;

      for (
        const match
        of content.matchAll(
          imagePattern,
        )
      ) {
        if (
          !/\balt\s*=/.test(match[1])
        ) {
          issues.push({
            code:
              'VIEW_A11Y_IMAGE_ALT',

            severity:
              'warning',

            view:
              source.name,

            message:
              'Image is missing an alt attribute.',
          });
        }
      }

      const buttonPattern =
        /<button\b([^>]*)>([\s\S]*?)<\/button>/gi;

      for (
        const match
        of content.matchAll(
          buttonPattern,
        )
      ) {
        const text =
          match[2]
            .replace(/<[^>]+>/g, '')
            .trim();

        if (
          !text
          && !/\baria-label\s*=/.test(
            match[1],
          )
        ) {
          issues.push({
            code:
              'VIEW_A11Y_BUTTON_NAME',

            severity:
              'warning',

            view:
              source.name,

            message:
              'Button has no accessible name.',
          });
        }
      }

      const ids =
        [...content.matchAll(
          /\bid\s*=\s*["']([^"']+)["']/g,
        )]
          .map((match) => match[1]);

      const seen = new Set();

      for (const id of ids) {
        if (seen.has(id)) {
          issues.push({
            code:
              'VIEW_A11Y_DUPLICATE_ID',

            severity:
              'warning',

            view:
              source.name,

            message:
              `Duplicate id [${id}] detected.`,
          });
        }

        seen.add(id);
      }
    }

    return {
      issues,
    };
  }
}

export default ViewAccessibilityAnalyzer;
