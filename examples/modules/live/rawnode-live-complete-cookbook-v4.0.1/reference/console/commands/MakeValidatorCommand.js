'use strict';

// src/console/commands/MakeValidatorCommand.js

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
  if (parts.length === 0) return 'NewValidator';

  let out = parts.map(p => p.charAt(0).toUpperCase() + p.slice(1)).join('');
  if (/^[0-9]/.test(out)) out = 'V' + out;
  return out.endsWith('Validator') ? out : out + 'Validator';
}

function renderValidator({ relPath, className }) {
  return `'use strict';

// ${relPath}

import { SchemaValidator } from '#validator';

/**
 * Validation schema for ${className}.
 *
 * Usage example:
 *   const validator = new ${className}();
 *   const result = validator.validate(data);
 */
export default class ${className} extends SchemaValidator {
  constructor(options = {}) {
    super(
      {
        // Example rules:
        // username: 'required|string|min:3',
        // email: 'required|email',
        // password: 'required|string|min:8',
      },
      options
    );
  }
}
`;
}

export class MakeValidatorCommand extends Command {
  signature = 'make:validator {name}';
  description = 'Create a new validator in app/Validators';

  async handle() {
    const name = this.argument('name');
    if (!name) {
      return this.error('Validator name is required. Example: make:validator User');
    }

    const normalized = normalizeName(name);
    const parts = normalized.split('/').filter(Boolean);

    const rawBase = parts.pop();
    const className = toClassName(rawBase);
    const dirParts = parts.map(toClassName);

    const appRoot = resolveAppRoot(this.app);
    const outDir = path.join(appRoot, 'app', 'Validators', ...dirParts);

    await ensureDir(outDir);

    const filePath = path.join(outDir, `${className}.js`);
    await assertNotExists(filePath);

    const relPath = path.relative(appRoot, filePath).replace(/\\/g, '/');
    const code = renderValidator({ relPath, className });

    await fs.writeFile(filePath, code, 'utf8');
    this.info(`Validator created: ${relPath}`);
  }
}
