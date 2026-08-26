'use strict';

// src/console/commands/MakeSeedCommand.js

import { Command } from '../Command.js';
import {
  ensureDir,
  assertNotExists,
  normalizeName,
  resolveAppRoot,
} from '../utils/GeneratorUtils.js';
import fs from 'node:fs/promises';
import path from 'node:path';

/* ---------------- helpers ---------------- */

function toClassName(input) {
  const s = String(input || '')
    .replace(/\.js$/i, '')
    .replace(/[^a-zA-Z0-9]+/g, ' ')
    .trim();

  const parts = s.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'NewSeed';

  let out = parts.map(p => p.charAt(0).toUpperCase() + p.slice(1)).join('');
  if (/^[0-9]/.test(out)) out = 'S' + out;
  return out.endsWith('Seed') ? out : out + 'Seed';
}

function renderSeed({ relPath, base }) {
  return `'use strict';

// ${relPath}

import ${base}Factory from '#app/Factories/${base}Factory.js';
import ${base} from '#app/Models/${base}.js';

/**
 * Seed: ${base}
 *
 * Usage example:
 *   const seed = new ${base}Seed(app);
 *   await seed.run();
 */
export default class ${base}Seed {
  constructor(app) {
    this.app = app;
  }

  /**
   * Run the seed.
   */
  async run() {
    // Build data using factory
    const records = ${base}Factory.makeMany(10);

    // Persist explicitly (example)
    // await ${base}.insertMany(records);

    return records.length;
  }
}
`;
}

/* ---------------- command ---------------- */

export class MakeSeedCommand extends Command {
  signature = 'make:seed {name}';
  description = 'Create a database seed in app/Seeds';

  async handle() {
    const name = this.argument('name');
    if (!name) {
      return this.error('Seed name is required. Example: make:seed User');
    }

    const normalized = normalizeName(name);
    const parts = normalized.split('/').filter(Boolean);

    const rawBase = parts.pop();
    const base = rawBase
      .replace(/\.js$/i, '')
      .replace(/[^a-zA-Z0-9]+/g, '')
      .replace(/^./, c => c.toUpperCase());

    const className = toClassName(base);
    const dirParts = parts.map(p =>
      p.replace(/[^a-zA-Z0-9]+/g, '')
       .replace(/^./, c => c.toUpperCase())
    );

    const appRoot = resolveAppRoot(this.app);
    const outDir = path.join(appRoot, 'app', 'Seeds', ...dirParts);

    await ensureDir(outDir);

    const filePath = path.join(outDir, `${className}.js`);
    await assertNotExists(filePath);

    const relPath = path.relative(appRoot, filePath).replace(/\\/g, '/');
    const code = renderSeed({ relPath, base });

    await fs.writeFile(filePath, code, 'utf8');
    this.info(`Seed created: ${relPath}`);
  }
}
