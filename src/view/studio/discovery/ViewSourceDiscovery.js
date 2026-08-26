'use strict';

import fs from 'node:fs/promises';
import path from 'node:path';

import {
  resolveInside,
  rootOf,
  sha256,
  sourceFormat,
  viewNameFromFile,
  walkFiles,
} from '../support/index.js';

export class ViewSourceDiscovery {
  constructor(options = {}) {
    this.app =
      options.app || null;

    this.root =
      path.resolve(
        options.root
        || rootOf(this.app),
      );

    this.directories =
      [
        ...new Set(
          (
            options.directories
            || [
              'resources/views',
            ]
          )
            .map(
              (entry) => (
                resolveInside(
                  this.root,
                  entry,
                  'View source directory',
                )
              ),
            ),
        ),
      ];

    this.maxFiles =
      Math.max(
        1,
        Number(options.maxFiles)
          || 100_000,
      );

    this.maxSourceBytes =
      Math.max(
        1,
        Number(options.maxSourceBytes)
          || 8 * 1024 * 1024,
      );
  }

  async discover() {
    const sources = [];
    const issues = [];

    for (
      const directory
      of this.directories
    ) {
      const files =
        await walkFiles(
          directory,
          {
            extensions:
              new Set([
                '.rnv',
                '.md',
                '.markdown',
                '.html',
              ]),

            maxFiles:
              this.maxFiles,
          },
        );

      for (const file of files) {
        const stat =
          await fs.stat(file);

        if (
          stat.size
          > this.maxSourceBytes
        ) {
          issues.push({
            code:
              'VIEW_SOURCE_TOO_LARGE',

            severity:
              'error',

            file:
              path.relative(
                this.root,
                file,
              ),

            message:
              `View source exceeds ${this.maxSourceBytes} bytes.`,
          });

          continue;
        }

        const bytes =
          await fs.readFile(file);

        sources.push({
          name:
            viewNameFromFile(
              directory,
              file,
            ),

          path:
            path.relative(
              this.root,
              file,
            )
              .split(path.sep)
              .join('/'),

          format:
            sourceFormat(file),

          bytes:
            stat.size,

          checksum:
            sha256(bytes),
        });
      }
    }

    return {
      sources:
        sources.sort(
          (left, right) => (
            left.name.localeCompare(
              right.name,
            )
          ),
        ),

      issues,
    };
  }
}

export default ViewSourceDiscovery;
