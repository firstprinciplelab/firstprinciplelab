'use strict';

// src/console/commands/MakePolicyCommand.js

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
  if (parts.length === 0) return 'NewPolicy';

  let out = parts.map(p => p.charAt(0).toUpperCase() + p.slice(1)).join('');
  if (/^[0-9]/.test(out)) out = 'P' + out;
  return out.endsWith('Policy') ? out : out + 'Policy';
}

function renderPolicy({ relPath, className }) {
  return `'use strict';

// ${relPath}

/**
 * Authorization policy.
 *
 * Usage example:
 *   const policy = new ${className}(app);
 *   policy.view(user, resource);
 */
export default class ${className} {
  constructor(app) {
    this.app = app;
  }

  /**
   * Determine whether the user can view the resource.
   */
  view(user, resource) {
    return false;
  }

  /**
   * Determine whether the user can create the resource.
   */
  create(user, resource) {
    return false;
  }

  /**
   * Determine whether the user can update the resource.
   */
  update(user, resource) {
    return false;
  }

  /**
   * Determine whether the user can delete the resource.
   */
  delete(user, resource) {
    return false;
  }
}
`;
}

export class MakePolicyCommand extends Command {
  signature = 'make:policy {name}';
  description = 'Create a new authorization policy in app/Policies';

  async handle() {
    const name = this.argument('name');
    if (!name) {
      return this.error('Policy name is required. Example: make:policy User');
    }

    const normalized = normalizeName(name);
    const parts = normalized.split('/').filter(Boolean);

    const rawBase = parts.pop();
    const className = toClassName(rawBase);
    const dirParts = parts.map(toClassName);

    const appRoot = resolveAppRoot(this.app);
    const outDir = path.join(appRoot, 'app', 'Policies', ...dirParts);

    await ensureDir(outDir);

    const filePath = path.join(outDir, `${className}.js`);
    await assertNotExists(filePath);

    const relPath = path.relative(appRoot, filePath).replace(/\\/g, '/');
    const code = renderPolicy({ relPath, className });

    await fs.writeFile(filePath, code, 'utf8');
    this.info(`Policy created: ${relPath}`);
  }
}
