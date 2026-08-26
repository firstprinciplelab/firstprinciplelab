'use strict';

// src/console/commands/MakeRepositoryCommand.js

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
  if (parts.length === 0) return 'NewRepository';

  let out = parts.map(p => p.charAt(0).toUpperCase() + p.slice(1)).join('');
  if (/^[0-9]/.test(out)) out = 'R' + out;
  return out.endsWith('Repository') ? out : out + 'Repository';
}

function renderRepository({ relPath, className }) {
  return `'use strict';

// ${relPath}

/**
 * Repository.
 *
 * Repositories encapsulate data-access logic.
 * They act as the boundary between services and persistence layers.
 *
 * Example usage:
 *   const repo = new ${className}(app);
 *   const user = await repo.findById(id);
 */
export default class ${className} {
  constructor(app) {
    this.app = app;
  }

  async findById(id) {
    // Implement lookup logic
    return null;
  }

  async findAll(criteria = {}) {
    // Implement query logic
    return [];
  }

  async create(data) {
    // Implement create logic
    return data;
  }

  async update(id, data) {
    // Implement update logic
    return data;
  }

  async delete(id) {
    // Implement delete logic
    return true;
  }
}
`;
}

export class MakeRepositoryCommand extends Command {
  signature = 'make:repository {name}';
  description = 'Create a new repository in app/Repositories';

  async handle() {
    const name = this.argument('name');
    if (!name) {
      return this.error('Repository name is required. Example: make:repository User');
    }

    const normalized = normalizeName(name);
    const parts = normalized.split('/').filter(Boolean);

    const rawBase = parts.pop();
    const className = toClassName(rawBase);
    const dirParts = parts.map(toClassName);

    const appRoot = resolveAppRoot(this.app);
    const outDir = path.join(appRoot, 'app', 'Repositories', ...dirParts);

    await ensureDir(outDir);

    const filePath = path.join(outDir, `${className}.js`);
    await assertNotExists(filePath);

    const relPath = path.relative(appRoot, filePath).replace(/\\/g, '/');
    const code = renderRepository({ relPath, className });

    await fs.writeFile(filePath, code, 'utf8');
    this.info(`Repository created: ${relPath}`);
  }
}
