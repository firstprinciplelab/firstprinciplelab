'use strict';

// src/console/commands/MakeGuardCommand.js

import { Command } from '../Command.js';
import {
  ensureDir,
  assertNotExists,
  normalizeName,
  resolveAppRoot,
} from '../utils/GeneratorUtils.js';
import fs from 'node:fs/promises';
import path from 'node:path';

function toClassName(input) {
  const s = String(input || '')
    .replace(/\.js$/i, '')
    .replace(/[^a-zA-Z0-9]+/g, ' ')
    .trim();

  const parts = s.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'NewGuard';

  let out = parts.map(p => p.charAt(0).toUpperCase() + p.slice(1)).join('');
  if (/^[0-9]/.test(out)) out = 'G' + out;
  return out.endsWith('Guard') ? out : out + 'Guard';
}

function renderGuard({ relPath, className }) {
  return `'use strict';

// ${relPath}

/**
 * Authentication / Authorization Guard.
 *
 * Guards are typically used to protect routes or actions.
 *
 * Example usage:
 *   router.middleware(new ${className}(app))
 *   // or inside route definitions / auth system
 */
export default class ${className} {
  constructor(app) {
    this.app = app;
  }

  /**
   * Determine whether the request is authorized.
   *
   * @param {Object} request
   * @param {Object} response
   * @param {Function} next
   */
  async handle(request, response, next) {
    // Example:
    // if (!request.user) {
    //   return response.status(401).json({ error: 'Unauthorized' });
    // }

    await next();
  }
}
`;
}

export class MakeGuardCommand extends Command {
  signature = 'make:guard {name}';
  description = 'Create a new auth guard in app/Guards';

  async handle() {
    const name = this.argument('name');
    if (!name) {
      return this.error('Guard name is required. Example: make:guard Auth');
    }

    const normalized = normalizeName(name);
    const parts = normalized.split('/').filter(Boolean);

    const rawBase = parts.pop();
    const className = toClassName(rawBase);
    const dirParts = parts.map(toClassName);

    const appRoot = resolveAppRoot(this.app);
    const outDir = path.join(appRoot, 'app', 'Guards', ...dirParts);

    await ensureDir(outDir);

    const filePath = path.join(outDir, `${className}.js`);
    await assertNotExists(filePath);

    const relPath = path.relative(appRoot, filePath).replace(/\\/g, '/');
    const code = renderGuard({ relPath, className });

    await fs.writeFile(filePath, code, 'utf8');
    this.info(`Guard created: ${relPath}`);
  }
}
