'use strict';

import path from 'node:path';
import {
  chmod,
  mkdir,
  readFile,
  rm,
  stat,
} from 'node:fs/promises';
import { CacheStudioError } from '../errors/CacheStudioError.js';
import {
  assertContained,
  atomicWrite,
  digest,
  exists,
  rootOf,
} from '../support/index.js';
import { CachePresetRegistry } from './CachePresetRegistry.js';
import * as Templates from './CacheTemplates.js';

export class CacheGenerator {
  constructor(options = {}) {
    this.app = options.app || null;
    this.root = rootOf(this.app, options.root);
    this.generation = options.generation || null;
    this.presets = options.presets || new CachePresetRegistry();
  }

  async generate(kind, name, options = {}) {
    const preset = this.presets.get(options.preset || 'default') || {};
    const context = Templates.templateContext(name, {
      ...preset,
      ...options,
    });
    const writes = buildWrites(kind, context, options);
    if (!writes.length) {
      throw new CacheStudioError(
        `Unsupported cache artifact kind: ${kind}`,
        { code: 'CACHE_STUDIO_GENERATOR_KIND_UNSUPPORTED' },
      );
    }

    const plan = this.generation?.plan
      ? this.generation.plan(`cache:${kind}:${context.base}`, {
        metadata: {
          generator: 'cache-studio',
          kind,
          name: context.base,
        },
      })
      : new FallbackPlan(
        this.root,
        `cache:${kind}:${context.base}`,
      );

    for (const entry of writes) {
      const target = this.generation?.path
        ? this.generation.path(entry.path)
        : await assertContained(this.root, entry.path);
      await assertContained(
        this.root,
        path.relative(this.root, target),
      );
      if (this.generation?.write) {
        this.generation.write(
          plan,
          entry.path,
          entry.content,
          {
            overwrite: options.force === true,
            force: options.force === true,
          },
        );
      } else {
        plan.write(target, entry.content, {
          overwrite: options.force === true,
          force: options.force === true,
        });
      }
    }

    return await plan.execute({
      dryRun: options.dryRun === true,
      diff: options.diff !== false,
    });
  }
}

function buildWrites(kind, ctx, options) {
  const story = options.storyName
    || (typeof options.story === 'string'
      ? options.story
      : 'default');

  const map = {
    definition: [{
      path: `app/Cache/Definitions/${ctx.base}Cache.js`,
      content: Templates.definitionTemplate(ctx),
    }],
    store: [{
      path: `app/Cache/Presets/${ctx.base}StorePreset.js`,
      content: Templates.storeTemplate(ctx),
    }],
    key: [{
      path: `app/Cache/Keys/${ctx.base}Key.js`,
      content: Templates.keyTemplate(ctx),
    }],
    warmer: [{
      path: `app/Cache/Warmers/${ctx.base}Warmer.js`,
      content: Templates.warmerTemplate(ctx),
    }],
    observer: [{
      path: `app/Cache/Observers/${ctx.base}Observer.js`,
      content: Templates.observerTemplate(ctx),
    }],
    policy: [{
      path: `app/Cache/Policies/${ctx.base}Policy.js`,
      content: Templates.policyTemplate(ctx),
    }],
    integration: [{
      path: `app/Cache/Integrations/${ctx.base}Integration.js`,
      content: Templates.integrationTemplate(ctx),
    }],
    event: [{
      path: `app/Cache/Events/${ctx.base}CacheInvalidated.js`,
      content: Templates.eventTemplate(ctx),
    }],
    listener: [{
      path: `app/Cache/Listeners/Invalidate${ctx.base}Cache.js`,
      content: Templates.listenerTemplate(ctx),
    }],
    story: [{
      path: `resources/cache/stories/${ctx.id}/${story}.js`,
      content: Templates.storyTemplate(ctx, story),
    }],
    preset: [{
      path: `app/Cache/Presets/${ctx.base}CachePreset.js`,
      content: Templates.presetTemplate(ctx),
    }],
    system: [{
      path: `app/Cache/Integrations/${ctx.base}SystemCache.js`,
      content: Templates.systemTemplate(ctx),
    }],
    test: [{
      path: `tests/Cache/Definitions/${ctx.base}Cache.test.js`,
      content: Templates.testTemplate(ctx),
    }],
  };

  if (kind !== 'cache') return map[kind] || [];

  const selected = options.all
    ? Object.keys(map)
    : [
      'definition',
      ...(options.key ? ['key'] : []),
      ...(options.warmer ? ['warmer'] : []),
      ...(options.observer ? ['observer'] : []),
      ...(options.policy ? ['policy'] : []),
      ...(options.integration ? ['integration'] : []),
      ...(options.event ? ['event', 'listener'] : []),
      ...(options.story ? ['story'] : []),
      ...(options.test ? ['test'] : []),
    ];

  return [...new Set(selected)]
    .flatMap((entry) => map[entry] || []);
}

class FallbackPlan {
  constructor(root, name) {
    this.root = root;
    this.name = name;
    this.operations = [];
  }

  write(target, content, options = {}) {
    this.operations.push({
      type: 'write',
      target,
      content,
      options,
    });
    return this;
  }

  async execute(options = {}) {
    const inspected = [];
    const prepared = [];
    for (const operation of this.operations) {
      const present = await exists(operation.target);
      const before = present
        ? await readFile(operation.target)
        : null;
      const beforeText = before == null ? '' : before.toString('utf8');
      const same = present && beforeText === operation.content;
      if (
        present
        && !same
        && operation.options.force !== true
      ) {
        throw new CacheStudioError(
          `Generation target exists: ${path.relative(this.root, operation.target)}`,
          { code: 'CACHE_STUDIO_GENERATION_TARGET_EXISTS' },
        );
      }
      const priorMode = present
        ? (await stat(operation.target)).mode & 0o777
        : null;
      const entry = Object.freeze({
        type: 'write',
        relative: path
          .relative(this.root, operation.target)
          .split(path.sep)
          .join('/'),
        action: same
          ? 'unchanged'
          : present
            ? 'replace'
            : 'create',
        bytes: Buffer.byteLength(operation.content),
        sha256: digest(operation.content),
      });
      inspected.push(entry);
      prepared.push({
        ...operation,
        action: entry.action,
        before,
        priorMode,
      });
    }

    if (options.dryRun) {
      return Object.freeze({
        ok: true,
        dryRun: true,
        name: this.name,
        operations: Object.freeze(inspected),
      });
    }

    const applied = [];
    try {
      for (const operation of prepared) {
        if (operation.action === 'unchanged') continue;
        await mkdir(path.dirname(operation.target), {
          recursive: true,
        });
        await atomicWrite(
          operation.target,
          operation.content,
          { mode: operation.priorMode || 0o644 },
        );
        applied.push(operation);
      }
    } catch (error) {
      for (const operation of applied.reverse()) {
        if (operation.action === 'create') {
          await rm(operation.target, { force: true });
          continue;
        }
        await atomicWrite(
          operation.target,
          operation.before,
          { mode: operation.priorMode || 0o644 },
        );
        if (operation.priorMode) {
          await chmod(operation.target, operation.priorMode);
        }
      }
      throw error;
    }

    return Object.freeze({
      ok: true,
      dryRun: false,
      name: this.name,
      operations: Object.freeze(inspected),
    });
  }
}

export default CacheGenerator;
