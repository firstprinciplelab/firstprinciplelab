'use strict';

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { LiveActionAnalyzer } from '../analysis/LiveActionAnalyzer.js';
import { LiveTreeAnalyzer } from '../analysis/LiveTreeAnalyzer.js';
import { LiveSecurityScanner } from '../analysis/LiveSecurityScanner.js';
import { LiveOwnershipAnalyzer } from '../analysis/LiveOwnershipAnalyzer.js';
import { LivePropsCompiler } from './LivePropsCompiler.js';
import { LiveViewContractCompiler } from './LiveViewContractCompiler.js';
import { digest, freeze, rootOf } from '../support/index.js';

export class LiveComponentCompiler {
  constructor({ app = null, root = null } = {}) {
    this.root = rootOf(app, root || process.cwd());
    this.props = new LivePropsCompiler();
    this.actions = new LiveActionAnalyzer();
    this.tree = new LiveTreeAnalyzer();
    this.security = new LiveSecurityScanner();
    this.ownership = new LiveOwnershipAnalyzer();
    this.views = new LiveViewContractCompiler({ app, root: this.root });
  }

  async compile(definition, { registry = null } = {}) {
    let source = '';
    if (definition.source) {
      try { source = await readFile(path.resolve(this.root, definition.source), 'utf8'); } catch {}
    }
    const props = this.props.compile(definition);
    const actions = this.actions.analyze(definition);
    const tree = this.tree.analyze(definition, registry);
    const security = this.security.scan(definition, { source });
    const ownership = this.ownership.analyze(definition);
    const view = await this.views.compile(definition);
    const errors = [...props.errors, ...tree.errors, ...security.errors, ...view.errors, ...ownership.findings.filter((item) => item.level === 'error')];
    const warnings = [...tree.warnings, ...security.warnings, ...actions.findings.filter((item) => item.level === 'warning'), ...ownership.findings.filter((item) => item.level === 'warning')];
    const manifest = {
      ...definition.toJSON(),
      compiled: { props: props.props, actions: actions.actions, tree: tree.children, view, ownership },
      sourceChecksum: source ? digest(source) : null,
      errors,
      warnings,
    };
    manifest.fingerprint = digest(manifest);
    return freeze({ ...manifest, ok: errors.length === 0 });
  }
}
export default LiveComponentCompiler;
