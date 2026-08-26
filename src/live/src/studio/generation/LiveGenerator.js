'use strict';

import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { exists, kebab, pascal, rootOf, safeRelative, stableJson, token, within, assertNoSymlinkEscape } from '../support/index.js';
import { LiveStudioValidationError } from '../errors/LiveStudioError.js';
import {
  companionTemplate, componentTemplate, layoutTemplate, listenerTemplate, middlewareTemplate,
  pageViewTemplate, policyTemplate, storyTemplate, testTemplate, viewTemplate,
} from './LiveTemplates.js';

const ROOTS = new Set(['app', 'resources', 'routes', 'tests', 'storage', 'config']);
const TYPE_DIRECTORIES = {
  component: 'Components', form: 'Forms', wizard: 'Forms/Wizards', page: 'Pages', layout: 'Layouts',
  nested: 'Nested', compound: 'Nested', stream: 'Streams', upload: 'Uploads', collaboration: 'Collaboration',
};

function normalizeName(value) {
  const name = pascal(value);
  if (!name || !/^[A-Za-z][A-Za-z0-9]*$/.test(name)) throw new LiveStudioValidationError('A safe Live artifact name is required.');
  return name;
}

export class LiveGenerator {
  constructor({ app = null, root = null } = {}) {
    this.app = app;
    this.root = rootOf(app, root || process.cwd());
  }

  plan(name, options = {}) {
    const ClassName = normalizeName(name);
    const type = String(options.type || 'component').toLowerCase();
    const key = kebab(ClassName);
    const directory = TYPE_DIRECTORIES[type] || 'Components';
    const viewFormat = options.viewFormat || options.view || 'rnv';
    const writes = [];
    const componentPath = options.path || `app/Live/${directory}/${ClassName}.js`;
    writes.push({ path: componentPath, content: componentTemplate(ClassName, { ...options, type, viewFormat }) });

    if (type === 'layout') {
      writes.push({ path: `resources/views/layouts/live/${key}.rnv`, content: layoutTemplate(ClassName, { mode: options.mode || (options.sdspa ? 'sdspa' : 'live') }) });
    } else {
      const extension = viewFormat === 'markdown' ? 'md' : 'rnv';
      writes.push({ path: `resources/views/live/${key}.${extension}`, content: type === 'page' ? pageViewTemplate(ClassName) : viewTemplate(ClassName, { ...options, type, viewFormat }) });
    }

    if (options.companion || options.stateOwner === 'hybrid') {
      writes.push({ path: `resources/assets/js/live/app/companions/${ClassName}Companion.js`, content: companionTemplate(ClassName) });
    }
    if (options.story || options.all) writes.push({ path: `resources/live/stories/${key}/default.js`, content: storyTemplate(ClassName, 'default', { type }) });
    if (options.test || options.all) writes.push({ path: `tests/Live/${ClassName}.test.js`, content: testTemplate(ClassName) });
    if (options.policy || options.all) writes.push({ path: `app/Live/Policies/${ClassName}Policy.js`, content: policyTemplate(ClassName) });
    if (options.middleware) writes.push({ path: `app/Live/Middleware/${pascal(options.middleware)}.js`, content: middlewareTemplate(options.middleware) });
    if (options.listener) writes.push({ path: `app/Live/Listeners/${pascal(options.listener)}.js`, content: listenerTemplate(options.listener) });

    const normalized = writes.map((entry) => {
      const relative = safeRelative(entry.path);
      const first = relative.split('/')[0];
      if (!ROOTS.has(first)) throw new LiveStudioValidationError(`Generation target root [${first}] is not allowed.`);
      return { ...entry, path: relative };
    });
    return {
      schemaVersion: 1,
      operation: 'generate',
      artifact: `live-${type}`,
      name: ClassName,
      type,
      key,
      writes: normalized,
      updates: [], skips: [], conflicts: [], warnings: [],
    };
  }

  async execute(name, options = {}) {
    const plan = this.plan(name, options);
    const dryRun = options.dryRun === true;
    const force = options.force === true;
    for (const entry of plan.writes) {
      const target = within(this.root, entry.path);
      await assertNoSymlinkEscape(this.root, target);
      if (await exists(target)) {
        if (!force) plan.conflicts.push({ path: entry.path, reason: 'exists' });
        else plan.updates.push(entry.path);
      }
    }
    if (plan.conflicts.length && !dryRun) throw new LiveStudioValidationError('Generation conflicts must be resolved or --force supplied.', { conflicts: plan.conflicts });
    if (dryRun) return { ...plan, dryRun: true };

    const transaction = path.join(this.root, 'storage/framework/live/generation', `${Date.now()}-${process.pid}-${token(4)}`);
    const backups = [];
    const created = [];
    await mkdir(transaction, { recursive: true });
    try {
      for (const entry of plan.writes) {
        const target = within(this.root, entry.path);
        await mkdir(path.dirname(target), { recursive: true });
        if (await exists(target)) {
          const backup = path.join(transaction, entry.path);
          await mkdir(path.dirname(backup), { recursive: true });
          await writeFile(backup, await readFile(target));
          backups.push({ target, backup });
        } else created.push(target);
        const temporary = `${target}.tmp-${token(4)}`;
        await writeFile(temporary, entry.content, { flag: 'wx' });
        await rename(temporary, target);
      }
      await writeFile(path.join(transaction, 'transaction.json'), `${stableJson({ plan, backups: backups.map((item) => ({ target: path.relative(this.root, item.target), backup: path.relative(this.root, item.backup) })), created: created.map((file) => path.relative(this.root, file)) }, 2)}\n`);
      return { ...plan, dryRun: false, transaction: path.relative(this.root, transaction).replaceAll(path.sep, '/') };
    } catch (error) {
      for (const file of created.reverse()) await rm(file, { force: true }).catch(() => {});
      for (const item of backups.reverse()) await writeFile(item.target, await readFile(item.backup)).catch(() => {});
      throw error;
    }
  }
}

export default LiveGenerator;
