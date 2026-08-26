'use strict';

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { deepFreeze } from '../support/index.js';

const RULES = Object.freeze([
  { code: 'eval', level: 'error', pattern: /\beval\s*\(/g, message: 'eval() is forbidden in generated enterprise frontend code.' },
  { code: 'function-constructor', level: 'error', pattern: /\bnew\s+Function\s*\(/g, message: 'The Function constructor is forbidden.' },
  { code: 'javascript-url', level: 'error', pattern: /javascript\s*:/gi, message: 'javascript: URL detected.' },
  { code: 'document-write', level: 'error', pattern: /document\.write\s*\(/g, message: 'document.write() is forbidden.' },
  { code: 'inner-html', level: 'warning', pattern: /\.innerHTML\s*=/g, message: 'Direct innerHTML assignment requires explicit trusted-content review.' },
  { code: 'unsafe-html', level: 'warning', pattern: /\bhtmlUnsafe\s*\(/g, message: 'htmlUnsafe() requires explicit policy review.' },
  { code: 'inline-event', level: 'warning', pattern: /\son[a-z]+\s*=\s*['"]/gi, message: 'Inline DOM event handler detected.' },
  { code: 'global-listener', level: 'warning', pattern: /(?:window|document|globalThis)\.addEventListener\s*\(/g, message: 'Global listener must have an explicit disposer or AbortSignal.' },
]);

export class FrontendSecurityScanner {
  constructor(options = {}) { this.root = path.resolve(options.root || process.cwd()); }
  async scan(files = [], options = {}) {
    const findings = [];
    for (const file of files) {
      if (!['.js', '.mjs', '.rnv', '.md'].includes(file.extension)) continue;
      const source = await readFile(path.join(this.root, file.path), 'utf8').catch(() => '');
      for (const rule of RULES) {
        rule.pattern.lastIndex = 0;
        for (let match; (match = rule.pattern.exec(source));) {
          findings.push(Object.freeze({ level: rule.level, code: rule.code, file: file.path, offset: match.index, message: rule.message }));
          if (findings.length >= Number(options.maxFindings || 5000)) break;
        }
      }
    }
    return deepFreeze({ ok: !findings.some((item) => item.level === 'error'), findings, summary: { errors: findings.filter((item) => item.level === 'error').length, warnings: findings.filter((item) => item.level === 'warning').length } });
  }
}
export { RULES as FRONTEND_SECURITY_RULES };
export default FrontendSecurityScanner;
