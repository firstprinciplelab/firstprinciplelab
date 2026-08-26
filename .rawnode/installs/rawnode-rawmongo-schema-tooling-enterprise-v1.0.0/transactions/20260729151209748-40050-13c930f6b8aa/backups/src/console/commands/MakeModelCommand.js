'use strict';

// src/console/commands/MakeModelCommand.js

import { Command } from '../Command.js';
import {
  ensureDir,
  assertNotExists,
  normalizeName,
  resolveAppRoot,
  parseFlags,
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
  if (parts.length === 0) return 'NewModel';

  let out = parts.map(p => p.charAt(0).toUpperCase() + p.slice(1)).join('');
  if (/^[0-9]/.test(out)) out = 'M' + out;
  return out;
}

function toCollectionName(className) {
  return className.toLowerCase() + 's';
}

function renderModel({
  relPath,
  className,
  collection,
  useValidator,
  useFactory,
}) {
  return `'use strict';

// ${relPath}

import { Model } from '#rawmongo';
${useValidator ? `import ${className}Validator from '#app/Validators/${className}Validator.js';\n` : ''}

/**
 * RawMongo Model: ${className}
 *
 * Design principles:
 * - No side effects in models
 * - Validation at input boundaries
 * - Side effects via observers
 * - Domain signaling via events
 */
export default class ${className} extends Model {
  /**
   * MongoDB collection name
   */
  static collection = '${collection}';

  /**
   * Schema definition (RawMongo)
   */
  static schema = {
    // Define fields here
  };

${useValidator ? `  /**
   * Optional validator reference (explicit)
   */
  static validator = ${className}Validator;
` : ''}

${useFactory ? `  /**
   * Optional factory hook (explicit)
   * Example:
   *   ${className}.factory().make()
   */
  // static factory() {
  //   return ${className}Factory.make();
  // }
` : ''}
}
`;
}

function renderObserver({ relPath, className }) {
  return `'use strict';

// ${relPath}

export default class ${className}Observer {
  constructor(app) {
    this.app = app;
  }

  async created(model) {
    // ...
  }

  async updated(model) {
    // ...
  }

  async deleted(model) {
    // ...
  }
}
`;
}

function renderEvent({ relPath, className }) {
  return `'use strict';

// ${relPath}

import { Event } from '#events/Event.js';

export default class ${className}Event extends Event {
  static eventName = '${className.toLowerCase()}:changed';

  constructor(payload = {}, meta = {}) {
    super(payload, meta);
  }
}
`;
}

/* ---------------- command ---------------- */

export class MakeModelCommand extends Command {
  signature = 'make:model {name}';
  description = 'Create a RawMongo model (Tier 2 flags supported)';

  async handle() {
    const name = this.argument('name');
    if (!name) {
      return this.error('Model name is required. Example: make:model User');
    }

    const flags = parseFlags(process.argv.slice(2));

    const useValidator = !!flags['--validator'];
    const useObserver  = !!flags['--observer'];
    const useEvents    = !!flags['--events'];
    const useFactory   = !!flags['--factory'];

    const normalized = normalizeName(name);
    const parts = normalized.split('/').filter(Boolean);

    const rawBase = parts.pop();
    const className = toClassName(rawBase);
    const dirParts = parts.map(toClassName);

    const collection = toCollectionName(className);
    const appRoot = resolveAppRoot(this.app);

    /* ---- model ---- */
    const modelDir = path.join(appRoot, 'app', 'Models', ...dirParts);
    await ensureDir(modelDir);

    const modelPath = path.join(modelDir, `${className}.js`);
    await assertNotExists(modelPath);

    const modelRel = path.relative(appRoot, modelPath).replace(/\\/g, '/');
    const modelCode = renderModel({
      relPath: modelRel,
      className,
      collection,
      useValidator,
      useFactory,
    });

    await fs.writeFile(modelPath, modelCode, 'utf8');
    this.info(`Model created: ${modelRel}`);

    /* ---- observer ---- */
    if (useObserver || useEvents) {
      const obsDir = path.join(appRoot, 'app', 'Observers', ...dirParts);
      await ensureDir(obsDir);

      const obsPath = path.join(obsDir, `${className}Observer.js`);
      await assertNotExists(obsPath);

      const obsRel = path.relative(appRoot, obsPath).replace(/\\/g, '/');
      const obsCode = renderObserver({ relPath: obsRel, className });

      await fs.writeFile(obsPath, obsCode, 'utf8');
      this.info(`Observer created: ${obsRel}`);
    }

    /* ---- event ---- */
    if (useEvents) {
      const evtDir = path.join(appRoot, 'app', 'Events', ...dirParts);
      await ensureDir(evtDir);

      const evtPath = path.join(evtDir, `${className}Event.js`);
      await assertNotExists(evtPath);

      const evtRel = path.relative(appRoot, evtPath).replace(/\\/g, '/');
      const evtCode = renderEvent({ relPath: evtRel, className });

      await fs.writeFile(evtPath, evtCode, 'utf8');
      this.info(`Event created: ${evtRel}`);
    }
  }
}
