'use strict';

// src/console/commands/MakeResourceCommand.js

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

function toClassBase(input) {
  const s = String(input || '')
    .replace(/\.js$/i, '')
    .replace(/[^a-zA-Z0-9]+/g, ' ')
    .trim();

  const parts = s.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'Resource';

  let out = parts.map(p => p.charAt(0).toUpperCase() + p.slice(1)).join('');
  if (/^[0-9]/.test(out)) out = 'R' + out;
  return out;
}

function toCollectionName(base) {
  return base.toLowerCase() + 's';
}

function toEventName(base) {
  return base.replace(/([a-z0-9])([A-Z])/g, '$1:$2').toLowerCase();
}

/* ---------------- renderers ---------------- */

function renderModel({ relPath, base }) {
  return `'use strict';

// ${relPath}

import { Model } from '#rawmongo';

/**
 * RawMongo Model: ${base}
 */
export default class ${base} extends Model {
  static collection = '${toCollectionName(base)}';

  static schema = {
    // Define fields here
  };

  // Optional (explicit):
  // static validator = ${base}Validator;
}
`;
}

function renderObserver({ relPath, base }) {
  return `'use strict';

// ${relPath}

/**
 * Model Observer: ${base}
 *
 * Register explicitly, for example:
 *   ${base}.observe(new ${base}Observer(app))
 */
export default class ${base}Observer {
  constructor(app) {
    this.app = app;
    this.events = app.resolve('events');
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

function renderEvent({ relPath, base }) {
  const eventName = toEventName(base);
  return `'use strict';

// ${relPath}

import { Event } from '#events/Event.js';

/**
 * Domain Event: ${base}Event
 */
export default class ${base}Event extends Event {
  static eventName = '${eventName}:changed';

  constructor(payload = {}, meta = {}) {
    super(payload, meta);
  }
}
`;
}

function renderController({ relPath, base }) {
  return `'use strict';

// ${relPath}

import ${base}Service from '#app/Services/${base}Service.js';
import ${base}Validator from '#app/Validators/${base}Validator.js';

export default class ${base}Controller {
  constructor(app) {
    this.app = app;
    this.service = new ${base}Service(app);
    this.validator = new ${base}Validator();
  }

  async index(req, res) {
    return res.json(await this.service.list());
  }

  async show(req, res) {
    return res.json(await this.service.get(req.params.id));
  }

  async store(req, res) {
    const result = this.validator.validate(req.body);
    if (!result.isValid) {
      return res.status(422).json(result.errors);
    }
    return res.json(await this.service.create(result.sanitizedData || req.body));
  }

  async update(req, res) {
    return res.json(await this.service.update(req.params.id, req.body));
  }

  async destroy(req, res) {
    await this.service.delete(req.params.id);
    return res.json({ success: true });
  }
}
`;
}

function renderService({ relPath, base }) {
  return `'use strict';

// ${relPath}

import ${base}Repository from '#app/Repositories/${base}Repository.js';

export default class ${base}Service {
  constructor(app) {
    this.app = app;
    this.repo = new ${base}Repository(app);
  }

  async list() { return this.repo.findAll(); }
  async get(id) { return this.repo.findById(id); }
  async create(data) { return this.repo.create(data); }
  async update(id, data) { return this.repo.update(id, data); }
  async delete(id) { return this.repo.delete(id); }
}
`;
}

function renderRepository({ relPath, base }) {
  return `'use strict';

// ${relPath}

export default class ${base}Repository {
  constructor(app) {
    this.app = app;
  }

  async findAll() { return []; }
  async findById(id) { return null; }
  async create(data) { return data; }
  async update(id, data) { return data; }
  async delete(id) { return true; }
}
`;
}

function renderValidator({ relPath, base }) {
  return `'use strict';

// ${relPath}

import { SchemaValidator } from '#validator';

export default class ${base}Validator extends SchemaValidator {
  constructor(options = {}) {
    super(
      {
        // Define validation rules here
      },
      options
    );
  }
}
`;
}

function renderPolicy({ relPath, base }) {
  return `'use strict';

// ${relPath}

export default class ${base}Policy {
  constructor(app) {
    this.app = app;
  }

  view() { return true; }
  create() { return true; }
  update() { return true; }
  delete() { return true; }
}
`;
}

/* ---------------- command ---------------- */

export class MakeResourceCommand extends Command {
  signature = 'make:resource {name}';
  description = 'Create a resource (controller, service, repository, validator, policy) with optional full domain scaffolding';

  async handle() {
    const name = this.argument('name');
    if (!name) {
      return this.error('Resource name is required. Example: make:resource User');
    }

    const flags = parseFlags(process.argv.slice(2));
    const withModel   = !!flags['--model'] || !!flags['--full'];
    const withObserver= !!flags['--observer'] || !!flags['--full'];
    const withEvents  = !!flags['--events'] || !!flags['--full'];

    const normalized = normalizeName(name);
    const parts = normalized.split('/').filter(Boolean);

    const rawBase = parts.pop();
    const base = toClassBase(rawBase);
    const dirParts = parts.map(toClassBase);

    const appRoot = resolveAppRoot(this.app);

    const targets = [];

    if (withModel) {
      targets.push({
        dir: ['app', 'Models', ...dirParts],
        file: `${base}.js`,
        render: renderModel,
      });
    }

    if (withObserver) {
      targets.push({
        dir: ['app', 'Observers', ...dirParts],
        file: `${base}Observer.js`,
        render: renderObserver,
      });
    }

    if (withEvents) {
      targets.push({
        dir: ['app', 'Events', ...dirParts],
        file: `${base}Event.js`,
        render: renderEvent,
      });
    }

    targets.push(
      {
        dir: ['app', 'Http', 'Controllers', ...dirParts],
        file: `${base}Controller.js`,
        render: renderController,
      },
      {
        dir: ['app', 'Services', ...dirParts],
        file: `${base}Service.js`,
        render: renderService,
      },
      {
        dir: ['app', 'Repositories', ...dirParts],
        file: `${base}Repository.js`,
        render: renderRepository,
      },
      {
        dir: ['app', 'Validators', ...dirParts],
        file: `${base}Validator.js`,
        render: renderValidator,
      },
      {
        dir: ['app', 'Policies', ...dirParts],
        file: `${base}Policy.js`,
        render: renderPolicy,
      }
    );

    for (const t of targets) {
      const outDir = path.join(appRoot, ...t.dir);
      await ensureDir(outDir);

      const filePath = path.join(outDir, t.file);
      await assertNotExists(filePath);

      const relPath = path.relative(appRoot, filePath).replace(/\\/g, '/');
      const code = t.render({ relPath, base });

      await fs.writeFile(filePath, code, 'utf8');
      this.info(`Created: ${relPath}`);
    }
  }
}
