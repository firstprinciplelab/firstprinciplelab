'use strict';

// src/console/commands/MakeFactoryCommand.js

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
  if (parts.length === 0) return 'NewFactory';

  let out = parts.map(p => p.charAt(0).toUpperCase() + p.slice(1)).join('');
  if (/^[0-9]/.test(out)) out = 'F' + out;
  return out.endsWith('Factory') ? out : out + 'Factory';
}

function renderFactory({ relPath, base }) {
  return `'use strict';

// ${relPath}

import Faker from '#faker';
import ${base} from '#app/Models/${base}.js';

/**
 * Factory for ${base} model.
 *
 * Usage examples:
 *   const data = ${base}Factory.make();
 *   const users = ${base}Factory.makeMany(10);
 *
 *   // Persist (example):
 *   // await ${base}.insert(data)
 */
export default class ${base}Factory {
  /**
   * Build one set of attributes.
   */
  static make(overrides = {}) {
    const faker = Faker.create();

    return {
      // Example attributes:
      // email: faker.internet.email(),
      // name: faker.person.fullName(),
      // createdAt: new Date(),
      ...overrides,
    };
  }

  /**
   * Build many attribute sets.
   */
  static makeMany(count = 1, overrides = {}) {
    const out = [];
    for (let i = 0; i < count; i++) {
      out.push(this.make(overrides));
    }
    return out;
  }
}
`;
}

/* ---------------- command ---------------- */

export class MakeFactoryCommand extends Command {
  signature = 'make:factory {name}';
  description = 'Create a model factory in app/Factories';

  async handle() {
    const name = this.argument('name');
    if (!name) {
      return this.error('Factory name is required. Example: make:factory User');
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
    const outDir = path.join(appRoot, 'app', 'Factories', ...dirParts);

    await ensureDir(outDir);

    const filePath = path.join(outDir, `${className}.js`);
    await assertNotExists(filePath);

    const relPath = path.relative(appRoot, filePath).replace(/\\/g, '/');
    const code = renderFactory({ relPath, base });

    await fs.writeFile(filePath, code, 'utf8');
    this.info(`Factory created: ${relPath}`);
  }
}
