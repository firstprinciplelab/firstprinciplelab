'use strict';

import path from 'node:path';
import { readFile, stat } from 'node:fs/promises';
import { scanModuleSpecifiers } from './ModuleScanner.mjs';

const EXTENSIONS = ['', '.js', '.mjs', '.cjs', '.json'];

async function exists(file) { try { return (await stat(file)).isFile(); } catch { return false; } }

async function resolveSpecifier(specifier, fromFile) {
  if (!specifier.startsWith('.') && !specifier.startsWith('/')) return null;
  const base = specifier.startsWith('/') ? specifier : path.resolve(path.dirname(fromFile), specifier);
  for (const extension of EXTENSIONS) {
    const candidate = `${base}${extension}`;
    if (await exists(candidate)) return path.resolve(candidate);
  }
  for (const extension of EXTENSIONS.slice(1)) {
    const candidate = path.join(base, `index${extension}`);
    if (await exists(candidate)) return path.resolve(candidate);
  }
  return null;
}

export class DependencyGraph {
  constructor() {
    this.forward = new Map();
    this.reverse = new Map();
    this.testFiles = new Set();
    this.diagnostics = [];
  }

  async build(testFiles, { signal } = {}) {
    this.testFiles = new Set(testFiles.map((file) => path.resolve(file)));
    const queue = Array.from(this.testFiles);
    const visited = new Set();
    while (queue.length) {
      if (signal?.aborted) throw signal.reason;
      const file = queue.shift();
      if (visited.has(file)) continue;
      visited.add(file);
      let source;
      try { source = await readFile(file, 'utf8'); }
      catch (error) { this.diagnostics.push({ type: 'graph:read-error', file, error: error.message }); continue; }
      const dependencies = new Set();
      for (const specifier of scanModuleSpecifiers(source)) {
        const dependency = await resolveSpecifier(specifier, file);
        if (!dependency) continue;
        dependencies.add(dependency);
        let parents = this.reverse.get(dependency);
        if (!parents) { parents = new Set(); this.reverse.set(dependency, parents); }
        parents.add(file);
        if (!visited.has(dependency)) queue.push(dependency);
      }
      this.forward.set(file, dependencies);
    }
    return this;
  }

  impacted(changedFiles) {
    const impacted = new Set();
    const queue = Array.from(changedFiles, (file) => path.resolve(file));
    const visited = new Set();
    while (queue.length) {
      const file = queue.shift();
      if (visited.has(file)) continue;
      visited.add(file);
      if (this.testFiles.has(file)) impacted.add(file);
      for (const parent of this.reverse.get(file) || []) queue.push(parent);
    }
    return Array.from(impacted).sort();
  }

  dependenciesOf(file, { transitive = true } = {}) {
    const output = new Set();
    const queue = [path.resolve(file)];
    while (queue.length) {
      const current = queue.shift();
      for (const dependency of this.forward.get(current) || []) {
        if (output.has(dependency)) continue;
        output.add(dependency);
        if (transitive) queue.push(dependency);
      }
    }
    return Array.from(output);
  }

  toJSON() {
    return {
      tests: Array.from(this.testFiles),
      edges: Array.from(this.forward, ([file, dependencies]) => [file, Array.from(dependencies)]),
      diagnostics: this.diagnostics,
    };
  }
}
