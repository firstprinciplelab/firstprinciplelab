'use strict';

import path from 'node:path';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { DataGenerationError } from '../errors/DataStudioError.js';
import { assertNoSymlinkEscape, bool, digest, exists, rootOf, safeRelative, within } from '../support/index.js';
import { DataPresetRegistry } from './DataPresetRegistry.js';
import * as Templates from './DataTemplates.js';

export class DataGenerator {
  constructor(options = {}) { this.app = options.app || null; this.root = rootOf(this.app, options.root); this.generation = options.generation || null; this.presets = options.presets || new DataPresetRegistry(); }

  async generate(kind, name, options = {}) {
    const preset = this.presets.get(options.preset || 'default') || {};
    const context = Templates.templateContext(name, { ...preset, ...options });
    const writes = buildWrites(kind, context, options);
    if (!writes.length) throw new DataGenerationError(`Unsupported data artifact kind: ${kind}`);
    const plan = this.generation?.plan ? this.generation.plan(`data:${kind}:${context.base}`, { metadata: { generator: 'data-studio', kind, name: context.base } }) : new FallbackPlan(this.root, `data:${kind}:${context.base}`);
    for (const entry of writes) {
      const target = this.generation?.path ? this.generation.path(entry.path) : within(this.root, entry.path);
      await assertNoSymlinkEscape(this.root, target);
      if (this.generation?.write) this.generation.write(plan, entry.path, entry.content, { overwrite: options.force === true, force: options.force === true });
      else plan.write(target, entry.content, { overwrite: options.force === true, force: options.force === true });
    }
    return await plan.execute({ dryRun: options.dryRun === true, diff: options.diff !== false });
  }
}

function buildWrites(kind, ctx, options) {
  const timestamp = utcTimestamp(); const story = options.storyName || (typeof options.story === 'string' ? options.story : 'default');
  const map = {
    model: [{ path: `app/Models/${ctx.base}.js`, content: Templates.modelTemplate(ctx) }],
    definition: [{ path: `app/Data/Definitions/${ctx.base}DataDefinition.js`, content: Templates.definitionTemplate(ctx) }],
    schema: [{ path: `database/schemas/${ctx.kebab}.js`, content: Templates.schemaTemplate(ctx) }],
    migration: [{ path: `database/migrations/${timestamp}_create_${ctx.collection}_collection.js`, content: Templates.migrationTemplate(ctx, timestamp) }],
    factory: [{ path: `app/Factories/${ctx.base}Factory.js`, content: Templates.factoryTemplate(ctx) }],
    seed: [{ path: `app/Seeds/${ctx.base}Seed.js`, content: Templates.seedTemplate(ctx) }],
    repository: [{ path: `app/Repositories/${ctx.base}Repository.js`, content: Templates.repositoryTemplate(ctx) }],
    observer: [{ path: `app/Observers/${ctx.base}Observer.js`, content: Templates.observerTemplate(ctx) }],
    validator: [{ path: `app/Validators/${ctx.base}DataValidator.js`, content: Templates.validatorTemplate(ctx) }],
    event: [{ path: `app/Events/${ctx.base}Created.js`, content: Templates.eventTemplate(ctx) }],
    query: [{ path: `app/Data/Queries/Active${ctx.base}Query.js`, content: Templates.queryTemplate(ctx) }],
    projection: [{ path: `app/Data/Projections/${ctx.base}SummaryProjection.js`, content: Templates.projectionTemplate(ctx) }],
    scope: [{ path: `app/Data/Scopes/Active${ctx.base}Scope.js`, content: Templates.scopeTemplate(ctx) }],
    cast: [{ path: `app/Data/Casts/${ctx.base}Cast.js`, content: Templates.castTemplate(ctx) }],
    backfill: [{ path: `database/backfills/${ctx.base}Backfill.js`, content: Templates.backfillTemplate(ctx) }],
    story: [{ path: `resources/data/stories/${ctx.kebab}/${story}.js`, content: Templates.storyTemplate(ctx, story) }],
    test: [{ path: `tests/Data/Models/${ctx.base}.test.js`, content: Templates.testTemplate(ctx) }],
  };
  if (kind !== 'data-model') return map[kind] || [];
  const selected = options.all ? Object.keys(map) : ['model','definition', ...(options.schema ? ['schema'] : []), ...(options.migration ? ['migration'] : []), ...(options.factory ? ['factory'] : []), ...(options.seed || options.seeder ? ['seed'] : []), ...(options.repository ? ['repository'] : []), ...(options.observer ? ['observer'] : []), ...(options.validator ? ['validator'] : []), ...(options.event ? ['event'] : []), ...(options.story ? ['story'] : []), ...(options.test ? ['test'] : [])];
  return [...new Set(selected)].flatMap((entry) => map[entry] || []);
}
function utcTimestamp() { const date = new Date(); const pad = (v,n=2) => String(v).padStart(n,'0'); return `${date.getUTCFullYear()}${pad(date.getUTCMonth()+1)}${pad(date.getUTCDate())}${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}${pad(date.getUTCMilliseconds(),3)}`; }

class FallbackPlan {
  constructor(root, name) { this.root = root; this.name = name; this.operations = []; }
  write(target, content, options = {}) { this.operations.push({ type: 'write', target, content, options }); return this; }
  async execute(options = {}) {
    const inspected = [];
    for (const operation of this.operations) { const present = await exists(operation.target); const before = present ? await readFile(operation.target, 'utf8') : ''; const same = present && before === operation.content; if (present && !same && operation.options.force !== true && !options.dryRun) throw new DataGenerationError(`Generation target exists: ${path.relative(this.root, operation.target)}`); inspected.push({ type: 'write', relative: path.relative(this.root, operation.target).split(path.sep).join('/'), action: same ? 'unchanged' : present ? 'replace' : 'create', bytes: Buffer.byteLength(operation.content), sha256: digest(operation.content) }); }
    if (options.dryRun) return Object.freeze({ ok: true, dryRun: true, name: this.name, operations: Object.freeze(inspected) });
    for (const operation of this.operations) { await mkdir(path.dirname(operation.target), { recursive: true }); await writeFile(operation.target, operation.content, { flag: operation.options.force === true ? 'w' : 'wx' }).catch(async (error) => { if (error.code === 'EEXIST' && operation.options.force === true) await writeFile(operation.target, operation.content); else throw error; }); }
    return Object.freeze({ ok: true, dryRun: false, name: this.name, operations: Object.freeze(inspected) });
  }
}
export default DataGenerator;
