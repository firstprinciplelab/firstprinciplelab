'use strict';

import { StyleIR } from './StyleIR.js';
import { StyleDiffEngine } from './StyleDiffEngine.js';
import { StylePatchCompiler } from './StylePatchCompiler.js';

export class IncrementalStyleCompiler {
  constructor(options = {}) {
    if (!options.compiler) throw new TypeError('IncrementalStyleCompiler requires the canonical CssCompiler.');
    if (!options.registry) throw new TypeError('IncrementalStyleCompiler requires a StyleIRRegistry.');
    this.compiler = options.compiler;
    this.registry = options.registry;
    this.ruleIndex = options.ruleIndex || null;
    this.diffEngine = options.diffEngine || new StyleDiffEngine(options.diff);
    this.patchCompiler = options.patchCompiler || new StylePatchCompiler(options.patch);
    this.metrics = options.metrics || null;
    this.sequence = new Map();
  }

  compile(source, options = {}) {
    const sheetId = String(options.id || options.sheetId || 'sheet');
    const compiled = this.compiler.compile(source, { ...options, id: sheetId });
    return this.registerCompiled(compiled, { ...options, id: sheetId });
  }

  registerCompiled(compiled, options = {}) {
    const sheetId = String(options.id || options.sheetId || compiled.id || 'sheet');
    const previous = this.registry.get(sheetId);
    const sequence = (this.sequence.get(sheetId) || previous?.revision?.sequence || 0) + 1;
    const next = StyleIR.fromSource(compiled.cssText, {
      ...options,
      sheetId,
      owner: options.owner,
      dependencies: options.dependencies,
      scopeId: compiled.scopeId,
      sequence,
      ruleIndex: this.ruleIndex,
      buildId: options.buildId,
      application: options.application,
      tenant: options.tenant,
    });
    const diff = this.diffEngine.diff(previous, next, options);
    const patch = this.patchCompiler.compile(diff, { previous, next });
    this.registry.register(next, { reason: options.reason || 'compile' });
    this.sequence.set(sheetId, sequence);
    this.metrics?.inc?.('style_ir_compiles_total');
    this.metrics?.observe?.('style_ir_patch_operations', patch.operations.length);
    return Object.freeze({ sheet: compiled, ir: next, previous, diff, patch, revision: next.revision });
  }

  remove(sheetId, options = {}) {
    const previous = this.registry.get(sheetId);
    if (!previous) return null;
    const diff = this.diffEngine.diff(previous, null, options);
    const patch = this.patchCompiler.compile(diff, { previous, next: null });
    this.registry.remove(sheetId);
    return Object.freeze({ previous, diff, patch });
  }
}

export default IncrementalStyleCompiler;
