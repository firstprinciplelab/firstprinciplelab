'use strict';

import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { FileDiscovery } from '../discovery/FileDiscovery.mjs';
import { DependencyGraph } from '../discovery/DependencyGraph.mjs';
import { RunPlanner } from '../planner/RunPlanner.mjs';
import { Scheduler } from '../scheduler/Scheduler.mjs';
import { RunCaches } from '../cache/RunCaches.mjs';

async function loadLifecycleModule(specifier, rootDir) {
  if (!specifier) return null;
  if (typeof specifier === 'function') return specifier;
  const target = String(specifier).startsWith('.') || path.isAbsolute(String(specifier))
    ? pathToFileURL(path.resolve(rootDir, String(specifier))).href
    : String(specifier);
  const module = await import(target);
  return module.default || module.setup || module.teardown || module;
}

export class ExecutionKernel {
  constructor(application) {
    this.application = application;
    this.config = application.config;
    this.context = application.context;
    this.caches = new RunCaches(this.config);
    this.discovery = new FileDiscovery(this.config);
    this.graph = null;
    this.globalTeardown = null;
  }

  async discover() {
    const result = await this.discovery.discover({ signal: this.context.signal });
    for (const diagnostic of result.diagnostics) await this.context.emit('diagnostic', diagnostic);
    return result.files;
  }

  async dependencyGraph(files) {
    if (!this.graph) this.graph = await new DependencyGraph().build(files, { signal: this.context.signal });
    return this.graph;
  }

  async setup() {
    const setup = await loadLifecycleModule(this.config.globalSetup, this.config.rootDir);
    if (typeof setup === 'function') {
      const result = await setup({ config: this.config, signal: this.context.signal, events: this.context.events });
      if (typeof result === 'function') this.globalTeardown = result;
      else if (result && typeof result.teardown === 'function') this.globalTeardown = result.teardown.bind(result);
    }
  }

  async teardown() {
    const configured = await loadLifecycleModule(this.config.globalTeardown, this.config.rootDir);
    const errors = [];
    for (const teardown of [this.globalTeardown, configured]) {
      if (typeof teardown !== 'function') continue;
      try { await teardown({ config: this.config, signal: this.context.signal, events: this.context.events }); } catch (error) { errors.push(error); }
    }
    this.globalTeardown = null;
    if (errors.length) throw new AggregateError(errors, 'Global teardown failed.');
  }

  async run(options = {}) {
    let teardownAttempted = false;
    try {
      await this.setup();
      let files = options.files ? Array.from(options.files) : await this.discover();
      if (this.config.filters.failed) {
        const failed = new Set(await this.caches.failedFiles());
        files = files.filter((file) => failed.has(file));
      }
      if (this.config.filters.related?.length) {
        const graph = await this.dependencyGraph(files);
        files = graph.impacted(this.config.filters.related.map((file) => path.resolve(this.config.rootDir, file)));
      }
      const durations = await this.caches.durationMap();
      const plan = new RunPlanner(this.config, { durations }).plan(files);
      return await new Scheduler(this.context, { caches: this.caches }).run(plan, {
        beforeComplete: async () => {
          teardownAttempted = true;
          await this.teardown();
        },
      });
    } catch (error) {
      if (!teardownAttempted) {
        teardownAttempted = true;
        try {
          await this.teardown();
        } catch (teardownError) {
          throw new AggregateError([error, teardownError], 'RawNode Test run and global teardown both failed.', { cause: error });
        }
      }
      throw error;
    }
  }
}
