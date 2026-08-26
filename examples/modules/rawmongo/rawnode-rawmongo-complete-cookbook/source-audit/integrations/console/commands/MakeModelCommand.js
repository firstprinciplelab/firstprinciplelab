'use strict';

// src/console/commands/MakeModelCommand.js

import path from 'node:path';
import { createHash } from 'node:crypto';
import { stat } from 'node:fs/promises';
import { Command } from '../Command.js';
import { normalizeName, parseFlags, resolveAppRoot } from '../utils/GeneratorUtils.js';
import {
  GenerationCoordinator,
  MigrationGenerator,
  SchemaGenerator,
  booleanOption,
  collectionNameFromModel,
  optionValue,
  pascalCase,
  snakeCase,
} from '#rawmongo/generation/index.js';

function flagSet(command) {
  const parsed = parseFlags(process.argv.slice(2));
  const input = command.input?.()?.payload?.() || {};
  return { ...parsed, ...input };
}

function modelParts(name) {
  const normalized = normalizeName(name);
  const parts = normalized.split('/').filter(Boolean);
  const rawBase = parts.pop();
  if (!rawBase) throw commandError('Model name is required.', 'RAWMONGO_MODEL_NAME_REQUIRED');
  return {
    normalized,
    className: pascalCase(rawBase, 'NewModel'),
    directories: parts.map((part) => pascalCase(part)),
    schemaDirectories: parts.map((part) => snakeCase(part)),
  };
}

function importPath(root, directories, file) {
  return [root, ...directories, file].filter(Boolean).join('/');
}

function renderModel(input) {
  const imports = [`import { Model } from '#rawmongo';`];
  if (input.useValidator) imports.push(`import ${input.className}Validator from '${input.validatorImport}';`);
  if (input.useFactory) imports.push(`import ${input.className}Factory from '${input.factoryImport}';`);
  return `'use strict';

// ${input.relativePath}

${imports.join('\n')}

/**
 * RawMongo model: ${input.className}
 *
 * Keep persistence rules explicit and side effects in observers/events.
 */
export default class ${input.className} extends Model {
  static collection = ${JSON.stringify(input.collection)};
${input.connection ? `  static connection = ${JSON.stringify(input.connection)};\n` : ''}${input.database ? `  static database = ${JSON.stringify(input.database)};\n` : ''}${input.useSchema ? `  static schemaDefinition = ${JSON.stringify(input.schemaId)};\n` : ''}
  static schema = {
    // Model-level field metadata belongs here when required by the ORM.
  };
${input.useValidator ? `
  static validator = ${input.className}Validator;
` : ''}${input.useFactory ? `
  static factory() {
    return ${input.className}Factory;
  }
` : ''}}
`;
}

function renderValidator(input) {
  return `'use strict';

// ${input.relativePath}

import * as ValidatorModule from '#validator';

const SchemaValidator = ValidatorModule.SchemaValidator
  || ValidatorModule.default?.SchemaValidator
  || ValidatorModule.default;

if (typeof SchemaValidator !== 'function') {
  throw new TypeError('RawNode SchemaValidator is not available from #validator.');
}

/** Input/domain validation for ${input.className}. */
export default class ${input.className}Validator extends SchemaValidator {
  constructor(options = {}) {
    super({
      // Example:
      // email: 'required|email',
      // name: 'required|string|max:120',
    }, options);
  }
}
`;
}

function renderFactory(input) {
  return `'use strict';

// ${input.relativePath}

import faker from '#faker';
import ${input.className} from '${input.modelImport}';

/** Factory for ${input.className}. */
export default class ${input.className}Factory {
  static make(overrides = {}) {
    void faker;
    return {
      // Define synthetic attributes here.
      ...overrides,
    };
  }

  static makeMany(count = 1, overrides = {}) {
    return Array.from({ length: Math.max(0, Number(count) || 0) }, () => this.make(overrides));
  }

  static async create(overrides = {}) {
    return await ${input.className}.create(this.make(overrides));
  }
}
`;
}

function renderObserver(input) {
  return `'use strict';

// ${input.relativePath}

/** Lifecycle observer for ${input.className}. */
export default class ${input.className}Observer {
  constructor(app) { this.app = app; }
  async creating(model) { void model; }
  async created(model) { void model; }
  async updating(model) { void model; }
  async updated(model) { void model; }
  async deleting(model) { void model; }
  async deleted(model) { void model; }
}
`;
}

function renderEvent(input) {
  return `'use strict';

// ${input.relativePath}

import { Event } from '#events/Event.js';

export default class ${input.className}Event extends Event {
  static eventName = ${JSON.stringify(input.eventName)};

  constructor(payload = {}, meta = {}) {
    super(payload, meta);
  }
}
`;
}

export class MakeModelCommand extends Command {
  signature = 'make:model {name} {--collection=} {--connection=} {--database=} {--validator} {--factory} {--observer} {--events} {--schema} {--migration} {--migration-name=} {--schema-path=} {--migration-path=} {--empty-schema} {--all} {--dry-run} {--diff} {--force}';
  description = 'Create a RawMongo model and optional transactional persistence scaffolding.';

  async handle() {
    const name = this.argument('name');
    if (!name) throw commandError('Model name is required. Example: make:model User', 'RAWMONGO_MODEL_NAME_REQUIRED');

    const flags = flagSet(this);
    const all = booleanOption(flags, ['all'], false);
    const useValidator = all || booleanOption(flags, ['validator'], false);
    const useFactory = all || booleanOption(flags, ['factory'], false);
    const useEvents = all || booleanOption(flags, ['events'], false);
    const useObserver = all || useEvents || booleanOption(flags, ['observer'], false);
    const useSchema = all || booleanOption(flags, ['schema'], false);
    const useMigration = all || booleanOption(flags, ['migration'], false);
    const force = booleanOption(flags, ['force'], false);
    const dryRun = booleanOption(flags, ['dryRun', 'dry-run', 'pretend'], false);
    const diff = booleanOption(flags, ['diff'], true);

    const parts = modelParts(name);
    const root = resolveAppRoot(this.app);
    const connection = optionValue(flags, 'connection') || null;
    const database = optionValue(flags, 'database', 'dbName', 'db-name') || null;
    const collection = String(optionValue(flags, 'collection') || collectionNameFromModel(parts.className));
    const namespace = parts.directories.join('/');
    const schemaNamespace = parts.schemaDirectories.join('/');
    const schemaId = snakeCase([...parts.schemaDirectories, parts.className].join('_'));

    const paths = {
      model: path.posix.join('app/Models', namespace, `${parts.className}.js`),
      validator: path.posix.join('app/Validators', namespace, `${parts.className}Validator.js`),
      factory: path.posix.join('app/Factories', namespace, `${parts.className}Factory.js`),
      observer: path.posix.join('app/Observers', namespace, `${parts.className}Observer.js`),
      event: path.posix.join('app/Events', namespace, `${parts.className}Event.js`),
    };

    const coordinator = new GenerationCoordinator(this.app, {
      root,
      allowedRoots: ['app', 'database'],
      generationManager: safeResolve(this.app, 'console.generation'),
    });
    const plan = coordinator.createPlan('make:model', {
      generator: 'rawnode.console.make-model',
      model: parts.className,
      collection,
      schema: useSchema,
      migration: useMigration,
    });
    const generated = [];
    const reused = [];
    let migrationArtifact = null;

    const add = async (relativePath, content, options = {}) => {
      if (options.reuseExisting === true && !force && await fileExists(path.resolve(root, relativePath))) {
        reused.push(relativePath);
        return;
      }
      coordinator.write(plan, relativePath, content, { force, mode: 0o644 });
      generated.push(relativePath);
    };

    try {
      await add(paths.model, renderModel({
        relativePath: paths.model,
        className: parts.className,
        collection,
        connection,
        database,
        useValidator,
        useFactory,
        useSchema,
        schemaId,
        validatorImport: `#${importPath('app/Validators', parts.directories, `${parts.className}Validator.js`)}`,
        factoryImport: `#${importPath('app/Factories', parts.directories, `${parts.className}Factory.js`)}`,
      }));

      if (useValidator) await add(paths.validator, renderValidator({ relativePath: paths.validator, className: parts.className }), { reuseExisting: true });
      if (useFactory) await add(paths.factory, renderFactory({
        relativePath: paths.factory,
        className: parts.className,
        modelImport: `#${importPath('app/Models', parts.directories, `${parts.className}.js`)}`,
      }), { reuseExisting: true });
      if (useObserver) await add(paths.observer, renderObserver({ relativePath: paths.observer, className: parts.className }));
      if (useEvents) await add(paths.event, renderEvent({
        relativePath: paths.event,
        className: parts.className,
        eventName: `${collection.replace(/_/g, ':')}:changed`,
      }));

      let schemaArtifact = null;
      if (useSchema) {
        const schemaGenerator = new SchemaGenerator(this.app, {
          root,
          coordinator,
          path: optionValue(flags, 'schemaPath', 'schema-path') || 'database/schemas',
        });
        schemaArtifact = await schemaGenerator.prepare(
          path.posix.join(schemaNamespace, parts.className),
          {
            collection,
            connection,
            database,
            empty: booleanOption(flags, ['emptySchema', 'empty-schema'], false),
          },
        );
        await add(schemaArtifact.relativePath, schemaArtifact.content);
      }

      if (useMigration) {
        const migrationGenerator = new MigrationGenerator(this.app, {
          root,
          coordinator,
          path: optionValue(flags, 'migrationPath', 'migration-path') || 'database/migrations',
          schemasPath: optionValue(flags, 'schemaPath', 'schema-path') || 'database/schemas',
        });
        const definition = schemaArtifact ? {
          id: schemaArtifact.id,
          collection,
          relativePath: schemaArtifact.relativePath,
          checksum: createHash('sha256').update(schemaArtifact.content).digest('hex'),
        } : null;
        const migrationName = optionValue(flags, 'migrationName', 'migration-name') || `create_${collection}_collection`;
        migrationArtifact = await migrationGenerator.prepare(migrationName, {
          create: collection,
          collection,
          blueprint: schemaArtifact?.blueprint,
          definition,
          connection,
          database,
          signal: this.signal,
          dryRun,
          pretend: dryRun,
        });
        await add(migrationArtifact.relativePath, migrationArtifact.content);
      }

      const execution = await coordinator.execute(plan, { dryRun, diff });
      const action = dryRun ? 'Would create' : 'Created';
      for (const relativePath of generated) this.success(`${action}: ${relativePath}`);
      for (const relativePath of reused) this.info(`Reused existing scaffold: ${relativePath}`);
      return Object.freeze({
        ok: execution.ok !== false,
        dryRun: execution.dryRun === true,
        model: parts.className,
        collection,
        connection,
        database,
        generated: Object.freeze([...generated]),
        reused: Object.freeze([...reused]),
        execution,
      });
    } finally {
      await migrationArtifact?.lease?.release?.().catch(() => {});
    }
  }
}

async function fileExists(file) {
  try { return (await stat(file)).isFile(); }
  catch (error) { if (error?.code === 'ENOENT') return false; throw error; }
}

function safeResolve(app, key) {
  try { return app?.resolve?.(key) ?? app?.container?.resolve?.(key) ?? null; }
  catch { return null; }
}

function commandError(message, code) {
  const error = new Error(message);
  error.name = 'RawMongoModelGenerationError';
  error.code = code;
  return error;
}

export default MakeModelCommand;
