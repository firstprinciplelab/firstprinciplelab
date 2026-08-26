'use strict';

import { BoundedMemoryOutput } from '../io/BoundedMemoryOutput.js';

export class RecipeRunner {
  constructor(options = {}) {
    if (!options.manager) throw new TypeError('RecipeRunner requires a ConsoleManager.');
    this.manager = options.manager;
    this.registry = options.registry;
    this.progress = options.progress || null;
    this.maxDepth = Math.max(1, Number(options.maxDepth) || 16);
    this.outputLimitBytes = Math.max(1_024, Number(options.outputLimitBytes) || 4 * 1024 * 1024);
  }

  async run(name, options = {}) {
    const recipe = this.registry.get(name);
    if (!recipe) throw new Error(`Recipe [${name}] is not defined.`);
    const depth = Math.max(0, Number(options.depth) || 0);
    if (depth >= this.maxDepth) throw new Error(`Recipe nesting exceeds ${this.maxDepth} levels.`);
    const completed = [];
    const results = [];
    const startedAt = Date.now();
    this._progress(options, 'recipe.started', { recipe: recipe.name, steps: recipe.steps.length });
    try {
      for (let index = 0; index < recipe.steps.length; index++) {
        throwIfAborted(options.signal, 'Recipe aborted.');
        const step = recipe.steps[index];
        this._progress(options, 'recipe.step.started', { recipe: recipe.name, index, step: describe(step) });
        let result;
        try { result = await this._runStep(step, { ...options, depth: depth + 1 }); }
        catch (error) {
          result = { ok: false, error: safeError(error) };
          results.push({ index, step: describe(step), result });
          this._progress(options, 'recipe.step.failed', { recipe: recipe.name, index, step: describe(step), error: result.error });
          if (!step.continueOnError) throw Object.assign(error, { recipeStep: index });
          continue;
        }
        const normalized = result?.toJSON?.() || result;
        results.push({ index, step: describe(step), result: normalized });
        completed.push(step);
        this._progress(options, 'recipe.step.completed', { recipe: recipe.name, index, step: describe(step), result: normalized });
        if (normalized?.ok === false && !step.continueOnError) throw new Error(`Recipe [${name}] failed at step ${index + 1}.`);
      }
      const output = { ok: results.every((entry) => entry.result?.ok !== false), recipe: name, durationMs: Date.now() - startedAt, results, rolledBack: false };
      this._progress(options, 'recipe.completed', output);
      return output;
    } catch (error) {
      const rollback = recipe.transactional && options.rollback !== false
        ? await this._rollback(completed, { ...options, depth: depth + 1 })
        : [];
      const failure = { ok: false, recipe: name, durationMs: Date.now() - startedAt, results, rollback, error: safeError(error) };
      this._progress(options, 'recipe.failed', failure);
      error.recipe = { name, results, rollback };
      if (options.throw === false) return failure;
      throw error;
    }
  }

  async _runStep(step, options) {
    if (step.type === 'callback') return await step.callback(options.context || options);
    const output = new BoundedMemoryOutput({ maxBytes: options.outputLimitBytes || this.outputLimitBytes });
    const errorOutput = new BoundedMemoryOutput({ maxBytes: options.outputLimitBytes || this.outputLimitBytes });
    const result = await this.manager.runCommand(step.command, step.args, {
      ...options,
      options: { ...(step.options || {}), ...(options.stepOptions || {}) },
      output,
      errorOutput,
      format: 'json',
      noInteraction: true,
      setProcessExitCode: false,
    });
    return { ...(result?.toJSON?.() || result), stdout: output.snapshot(), stderr: errorOutput.snapshot() };
  }

  async _rollback(completed, options) {
    const results = [];
    for (const step of [...completed].reverse()) {
      if (!step.rollback) continue;
      try {
        let value;
        if (typeof step.rollback === 'function') value = await step.rollback(options.context || options);
        else {
          const output = new BoundedMemoryOutput({ maxBytes: options.outputLimitBytes || this.outputLimitBytes });
          const errorOutput = new BoundedMemoryOutput({ maxBytes: options.outputLimitBytes || this.outputLimitBytes });
          value = await this.manager.runCommand(step.rollback.command, step.rollback.args || [], {
            ...options,
            options: step.rollback.options || {},
            output,
            errorOutput,
            format: 'json',
            noInteraction: true,
            setProcessExitCode: false,
          });
          value = { ...(value?.toJSON?.() || value), stdout: output.snapshot(), stderr: errorOutput.snapshot() };
        }
        results.push({ ok: true, step: describe(step), result: value?.toJSON?.() || value });
      } catch (error) { results.push({ ok: false, step: describe(step), error: safeError(error) }); }
    }
    return results;
  }

  _progress(options, event, payload) {
    const bus = options.context?.progressBus || options.progress || this.progress;
    const correlationId = options.correlationId || options.context?.correlationId || `recipe:${payload.recipe || 'run'}`;
    try { bus?.publish?.(correlationId, event, payload); } catch {}
  }
}
function describe(step) { return { type: step.type, command: step.command || null, label: step.label || null }; }
function throwIfAborted(signal, message) { if (signal?.aborted) throw signal.reason instanceof Error ? signal.reason : new DOMException(message, 'AbortError'); }
function safeError(error) { return { name: error?.name || 'Error', code: error?.code || null, message: error?.message || String(error) }; }
export default RecipeRunner;
