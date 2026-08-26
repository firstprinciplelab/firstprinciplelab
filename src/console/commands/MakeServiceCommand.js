'use strict';

// src/console/commands/MakeServiceCommand.js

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
  if (parts.length === 0) return 'NewService';

  let out = parts.map(p => p.charAt(0).toUpperCase() + p.slice(1)).join('');
  if (/^[0-9]/.test(out)) out = 'S' + out;
  return out.endsWith('Service') ? out : out + 'Service';
}

function renderService({ relPath, className }) {
  return `'use strict';

// ${relPath}

/**
 * Application Service.
 *
 * Services encapsulate business logic and orchestration.
 *
 * Usage example:
 *   const service = new ${className}(app);
 *   await service.execute(payload);
 */
export default class ${className} {
  constructor(app) {
    this.app = app;
  }

  /**
   * Execute the service logic.
   *
   * @param {Object} payload
   */
  async execute(payload = {}) {
    // Implement service logic here
    return null;
  }
}
`;
}

export class MakeServiceCommand extends Command {
  signature = 'make:service {name}';
  description = 'Create a new application service in app/Services';

  async handle() {
    const name = this.argument('name');
    if (!name) {
      return this.error('Service name is required. Example: make:service User');
    }

    const normalized = normalizeName(name);
    const parts = normalized.split('/').filter(Boolean);

    const rawBase = parts.pop();
    const className = toClassName(rawBase);
    const dirParts = parts.map(toClassName);

    const appRoot = resolveAppRoot(this.app);
    const outDir = path.join(appRoot, 'app', 'Services', ...dirParts);

    await ensureDir(outDir);

    const filePath = path.join(outDir, `${className}.js`);
    await assertNotExists(filePath);

    const relPath = path.relative(appRoot, filePath).replace(/\\/g, '/');
    const code = renderService({ relPath, className });

    await fs.writeFile(filePath, code, 'utf8');
    this.info(`Service created: ${relPath}`);
  }
}
