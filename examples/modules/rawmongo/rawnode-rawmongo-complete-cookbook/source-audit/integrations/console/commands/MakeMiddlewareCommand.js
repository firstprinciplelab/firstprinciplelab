'use strict';

// src/console/commands/MakeMiddlewareCommand.js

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
  if (parts.length === 0) return 'NewMiddleware';

  let out = parts.map(p => p.charAt(0).toUpperCase() + p.slice(1)).join('');
  if (/^[0-9]/.test(out)) out = 'M' + out;
  return out.endsWith('Middleware') ? out : out + 'Middleware';
}

function renderMiddleware({ relPath, className }) {
  return `'use strict';

// ${relPath}

/**
 * HTTP Middleware.
 *
 * Usage (example):
 *   router.middleware(new ${className}(app))
 *   // or registered globally in Kernel / config
 */
export default class ${className} {
  constructor(app) {
    this.app = app;
  }

  async handle(request, response, next) {
    // Before request

    await next();

    // After response
  }
}
`;
}

export class MakeMiddlewareCommand extends Command {
  signature = 'make:middleware {name}';
  description = 'Create a new HTTP middleware in app/Middleware';

  async handle() {
    const name = this.argument('name');
    if (!name) {
      return this.error('Middleware name is required. Example: make:middleware Auth');
    }

    const normalized = normalizeName(name);
    const parts = normalized.split('/').filter(Boolean);

    const rawBase = parts.pop();
    const className = toClassName(rawBase);
    const dirParts = parts.map(toClassName);

    const appRoot = resolveAppRoot(this.app);
    const outDir = path.join(appRoot, 'app', 'Middleware', ...dirParts);

    await ensureDir(outDir);

    const filePath = path.join(outDir, `${className}.js`);
    await assertNotExists(filePath);

    const relPath = path.relative(appRoot, filePath).replace(/\\/g, '/');
    const code = renderMiddleware({ relPath, className });

    await fs.writeFile(filePath, code, 'utf8');
    this.info(`Middleware created: ${relPath}`);
  }
}
