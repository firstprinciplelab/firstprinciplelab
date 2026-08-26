'use strict';

import fs from 'node:fs/promises';
import path from 'node:path';

import {
  resolveInside,
} from '../support/index.js';

const RULES =
  Object.freeze([
    {
      code:
        'VIEW_RAW_OUTPUT',

      severity:
        'warning',

      regex:
        /\{!![\s\S]*?!!\}/,

      message:
        'View uses raw output and must receive trusted HTML.',
    },
    {
      code:
        'VIEW_INLINE_SCRIPT',

      severity:
        'error',

      regex:
        /<script\b(?![^>]*\btype\s*=\s*["'](?:text\/plain|application\/(?:json|ld\+json))["'])/i,

      message:
        'View contains executable inline script markup.',
    },
    {
      code:
        'VIEW_INLINE_HANDLER',

      severity:
        'error',

      regex:
        /\son[a-z]+\s*=/i,

      message:
        'View contains an inline event handler.',
    },
    {
      code:
        'VIEW_JAVASCRIPT_URL',

      severity:
        'error',

      regex:
        /(?:href|src|action)\s*=\s*["']\s*javascript:/i,

      message:
        'View contains a javascript: URL.',
    },
    {
      code:
        'VIEW_DATA_HTML',

      severity:
        'warning',

      regex:
        /(?:href|src)\s*=\s*["']\s*data:text\/html/i,

      message:
        'View contains a data:text/html URL.',
    },
  ]);

export class ViewSecurityAnalyzer {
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
      const file =
        resolveInside(
          this.root,
          source.path,
          'View security source',
        );

      const content =
        await fs.readFile(
          file,
          'utf8',
        );

      for (const rule of RULES) {
        if (rule.regex.test(content)) {
          issues.push({
            code:
              rule.code,

            severity:
              rule.severity,

            view:
              source.name,

            file:
              source.path,

            message:
              rule.message,
          });
        }
      }
    }

    return {
      issues,
    };
  }
}

export default ViewSecurityAnalyzer;
