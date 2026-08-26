'use strict';

// src/console/commands/MakeProviderCommand.js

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
  if (parts.length === 0) return 'NewServiceProvider';

  let out = parts.map(p => p.charAt(0).toUpperCase() + p.slice(1)).join('');
  if (/^[0-9]/.test(out)) out = 'P' + out;
  return out.endsWith('ServiceProvider') ? out : out + 'ServiceProvider';
}

function renderProvider({ relPath, className }) {
  return `'use strict';

// ${relPath}

/**
 * Service Provider.
 *
 * Providers are responsible for:
 *  - binding services into the container
 *  - performing boot-time setup
 *
 * This provider can be auto-discovered if placed under app/Providers.
 */
export class ${className} {
  static dependencies = ['app'];
  static priority = 0;

  constructor(app) {
    this.app = app;
  }

  /**
   * Register bindings into the container.
   * This method should be synchronous.
   */
  register() {
    // Example:
    // this.app.bind('example', () => new ExampleService());
  }

  /**
   * Boot logic after all providers are registered.
   */
  async boot() {
    // Optional boot logic
  }
}
`;
}

export class MakeProviderCommand extends Command {
  signature = 'make:provider {name}';
  description = 'Create a new service provider in app/Providers';

  async handle() {
    const name = this.argument('name');
    if (!name) {
      return this.error('Provider name is required. Example: make:provider Cache');
    }

    const normalized = normalizeName(name);
    const parts = normalized.split('/').filter(Boolean);

    const rawBase = parts.pop();
    const className = toClassName(rawBase);
    const dirParts = parts.map(toClassName);

    const appRoot = resolveAppRoot(this.app);
    const outDir = path.join(appRoot, 'app', 'Providers', ...dirParts);

    await ensureDir(outDir);

    const filePath = path.join(outDir, `${className}.js`);
    await assertNotExists(filePath);

    const relPath = path.relative(appRoot, filePath).replace(/\\/g, '/');
    const code = renderProvider({ relPath, className });

    await fs.writeFile(filePath, code, 'utf8');
    this.info(`Service provider created: ${relPath}`);
  }
}
