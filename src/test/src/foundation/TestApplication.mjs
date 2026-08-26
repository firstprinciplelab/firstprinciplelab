'use strict';

import { ConfigLoader } from '../config/ConfigLoader.mjs';
import { RunContext } from '../runtime/RunContext.mjs';
import { ExecutionKernel } from '../runtime/ExecutionKernel.mjs';
import { ReporterBus } from '../reporters/ReporterBus.mjs';
import { PluginManager } from '../plugins/PluginManager.mjs';
import { TestMetrics } from '../observability/TestMetrics.mjs';
import { serializeError } from '../runtime/errors.mjs';
import { finalizeSummary } from '../runtime/summary.mjs';

export class TestApplication {
  constructor(configuration, options = {}) {
    this.config = configuration;
    this.options = options;
    this.context = new RunContext(configuration, options);
    this.reporters = null;
    this.metrics = new TestMetrics().attach(this.context.events);
    this.plugins = new PluginManager(this);
    this.kernel = new ExecutionKernel(this);
    this.booted = false;
    this.closed = false;
  }

  static async create(options = {}) {
    const loader = new ConfigLoader({ cwd: options.cwd || process.cwd(), env: options.env || process.env });
    const config = await loader.load({ config: options.config, configFile: options.configFile, overrides: options.overrides });
    const application = new TestApplication(config, options);
    await application.boot();
    return application;
  }

  async boot() {
    if (this.booted) return this;
    this.reporters = await ReporterBus.create(this.config);
    this.reporters.attach(this.context.events);
    await this.plugins.installAll(this.config.plugins);
    this.booted = true;
    return this;
  }

  async run(options = {}) {
    if (this.closed) throw new Error('RawNode Test application is closed.');
    if (!this.booted) await this.boot();
    this.context.state = 'running';
    try {
      const result = await this.kernel.run(options);
      const reporterErrors = this.reporters?.takeErrors?.() || [];
      if (reporterErrors.length) {
        result.reporters ||= { failed: 0 };
        result.reporters.failed = Math.max(result.reporters.failed || 0, reporterErrors.length);
        const known = new Set(result.failures
          .filter((failure) => failure?.code === 'RNT_REPORTER_FAILURE')
          .map((failure) => `${failure.reporter}:${failure.message}`));
        for (const record of reporterErrors) {
          const serialized = serializeError(record.error);
          const key = `${record.reporter}:${serialized.message}`;
          if (known.has(key)) continue;
          known.add(key);
          result.failures.push({
            ...serialized,
            code: 'RNT_REPORTER_FAILURE',
            reporter: record.reporter,
          });
        }
        finalizeSummary(result, { failOnFlaky: this.config.failOnFlaky });
      }
      this.context.state = 'completed';
      return result;
    } catch (error) {
      this.context.state = 'failed';
      throw error;
    }
  }

  abort(reason) { return this.context.abort(reason); }

  async close() {
    if (this.closed) return;
    this.closed = true;
    const errors = [];
    try { await this.plugins.dispose(); } catch (error) { errors.push(error); }
    try { await this.reporters?.dispose(); } catch (error) { errors.push(error); }
    try { this.metrics.dispose(); } catch (error) { errors.push(error); }
    try { await this.context.dispose(); } catch (error) { errors.push(error); }
    if (errors.length) throw new AggregateError(errors, 'RawNode Test shutdown failed.');
  }
}

export async function run(options = {}) {
  const application = await TestApplication.create(options);
  try { return await application.run(options); }
  finally { await application.close(); }
}
