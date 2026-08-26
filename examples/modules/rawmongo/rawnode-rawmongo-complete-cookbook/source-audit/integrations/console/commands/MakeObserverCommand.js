'use strict';

// src/console/commands/MakeObserverCommand.js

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
  if (parts.length === 0) return 'NewObserver';

  let out = parts.map(p => p.charAt(0).toUpperCase() + p.slice(1)).join('');
  if (/^[0-9]/.test(out)) out = 'O' + out;
  return out.endsWith('Observer') ? out : out + 'Observer';
}

function renderObserver({ relPath, className }) {
  return `'use strict';

// ${relPath}

/**
 * Model / Domain Observer.
 *
 * Observers react to lifecycle events and domain changes.
 *
 * Typical use cases:
 *  - audit logging
 *  - cache invalidation
 *  - side effects (events, notifications)
 *
 * Example registration:
 *   UserModel.observe(new ${className}(app))
 */
export default class ${className} {
  constructor(app) {
    this.app = app;
  }

  /**
   * Called before a record is created.
   */
  async creating(model) {
    // ...
  }

  /**
   * Called after a record is created.
   */
  async created(model) {
    // ...
  }

  /**
   * Called before a record is updated.
   */
  async updating(model) {
    // ...
  }

  /**
   * Called after a record is updated.
   */
  async updated(model) {
    // ...
  }

  /**
   * Called before a record is deleted.
   */
  async deleting(model) {
    // ...
  }

  /**
   * Called after a record is deleted.
   */
  async deleted(model) {
    // ...
  }
}
`;
}

export class MakeObserverCommand extends Command {
  signature = 'make:observer {name}';
  description = 'Create a new observer in app/Observers';

  async handle() {
    const name = this.argument('name');
    if (!name) {
      return this.error('Observer name is required. Example: make:observer User');
    }

    const normalized = normalizeName(name);
    const parts = normalized.split('/').filter(Boolean);

    const rawBase = parts.pop();
    const className = toClassName(rawBase);
    const dirParts = parts.map(toClassName);

    const appRoot = resolveAppRoot(this.app);
    const outDir = path.join(appRoot, 'app', 'Observers', ...dirParts);

    await ensureDir(outDir);

    const filePath = path.join(outDir, `${className}.js`);
    await assertNotExists(filePath);

    const relPath = path.relative(appRoot, filePath).replace(/\\/g, '/');
    const code = renderObserver({ relPath, className });

    await fs.writeFile(filePath, code, 'utf8');
    this.info(`Observer created: ${relPath}`);
  }
}
