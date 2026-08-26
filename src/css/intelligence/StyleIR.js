'use strict';

import { CssRuleIndex } from '../analysis/CssRuleIndex.js';
import { StyleIRNode } from './StyleIRNode.js';
import { canonicalId, deepFreeze, sha256 } from './support.js';

const TOKEN_REFERENCE = /var\(\s*(--[A-Za-z0-9_-]+)/g;

export class StyleIR {
  constructor(input = {}) {
    this.sheetId = String(input.sheetId || input.id || 'sheet');
    this.owner = input.owner == null ? null : String(input.owner);
    this.cssText = String(input.cssText || '');
    this.sourceHash = String(input.sourceHash || sha256(this.cssText));
    this.nodes = new Map();
    this.children = new Map();
    this.reverse = new Map();
    this.revision = input.revision || null;
    for (const node of input.nodes || []) this.add(node);
    this.revision ||= Object.freeze({ sequence: 0, hash: this.digest(), createdAt: new Date().toISOString() });
  }

  static fromSource(source, options = {}) {
    const cssText = String(source ?? '');
    const sheetId = String(options.sheetId || options.id || 'sheet');
    const owner = options.owner == null ? null : String(options.owner);
    const indexer = options.ruleIndex || new CssRuleIndex({ maxRules: options.maxRules, maxDeclarations: options.maxDeclarations });
    const index = indexer.parse(cssText, { sheetId });
    const nodes = [];
    const sheetNode = new StyleIRNode({
      id: `sheet:${sheetId}`,
      kind: 'sheet',
      sheetId,
      metadata: { owner, bytes: index.sourceBytes, sourceHash: sha256(cssText), scopeId: options.scopeId || null },
      dependencies: options.dependencies || [],
    });
    nodes.push(sheetNode);

    const atRuleByPath = new Map();
    const ensureAtRulePath = (parents) => {
      let parentId = sheetNode.id;
      let path = '';
      for (let depth = 0; depth < parents.length; depth++) {
        const prelude = parents[depth];
        path = `${path}/${prelude}`;
        if (!atRuleByPath.has(path)) {
          const node = new StyleIRNode({
            id: canonicalId('style-at-rule', sheetId, path),
            kind: 'at-rule',
            sheetId,
            parentId,
            prelude,
            order: depth,
            metadataIdentity: path,
          });
          atRuleByPath.set(path, node);
          nodes.push(node);
        }
        parentId = atRuleByPath.get(path).id;
      }
      return parentId;
    };

    const ruleOccurrences = new Map();
    for (const rule of index.rules) {
      const parentId = ensureAtRulePath(rule.parents || []);
      const ruleKey = `${parentId}|${rule.selectorText}`;
      const occurrence = ruleOccurrences.get(ruleKey) || 0;
      ruleOccurrences.set(ruleKey, occurrence + 1);
      const ruleNode = new StyleIRNode({
        id: canonicalId('style-rule', sheetId, parentId, rule.selectorText, occurrence),
        kind: 'rule',
        sheetId,
        parentId,
        selector: rule.selectorText,
        order: rule.order,
        start: rule.start,
        end: rule.end,
        occurrence,
        metadata: { selectors: [...rule.selectors], parents: [...rule.parents] },
      });
      nodes.push(ruleNode);
      const declarationOccurrences = new Map();
      for (const declaration of rule.declarations || []) {
        const key = declaration.property;
        const declarationOccurrence = declarationOccurrences.get(key) || 0;
        declarationOccurrences.set(key, declarationOccurrence + 1);
        const dependencies = tokenReferences(declaration.value);
        const declarationNode = new StyleIRNode({
          id: canonicalId('style-declaration', sheetId, ruleNode.id, declaration.property, declarationOccurrence),
          kind: 'declaration',
          sheetId,
          parentId: ruleNode.id,
          selector: rule.selectorText,
          property: declaration.property,
          value: declaration.value,
          important: declaration.important,
          order: rule.order,
          occurrence: declarationOccurrence,
          dependencies,
          metadata: { ruleId: rule.id, parents: [...rule.parents] },
        });
        nodes.push(declarationNode);
        for (const variable of dependencies) {
          nodes.push(new StyleIRNode({
            id: canonicalId('style-token-reference', sheetId, declarationNode.id, variable),
            kind: 'token-reference',
            sheetId,
            parentId: declarationNode.id,
            value: variable,
            metadataIdentity: `${declarationNode.id}:${variable}`,
          }));
        }
      }
    }
    const ir = new StyleIR({ sheetId, owner, cssText, nodes });
    ir.revision = Object.freeze({
      application: options.application || null,
      tenant: options.tenant || null,
      buildId: options.buildId || null,
      sequence: Number(options.sequence || 0),
      hash: ir.digest(),
      createdAt: options.createdAt || new Date().toISOString(),
    });
    return ir;
  }

  add(input) {
    const node = input instanceof StyleIRNode ? input : new StyleIRNode(input);
    this.nodes.set(node.id, node);
    if (node.parentId) {
      const children = this.children.get(node.parentId) || new Set();
      children.add(node.id);
      this.children.set(node.parentId, children);
    }
    for (const dependency of node.dependencies || []) {
      const dependents = this.reverse.get(dependency) || new Set();
      dependents.add(node.id);
      this.reverse.set(dependency, dependents);
    }
    return node;
  }

  get(id) { return this.nodes.get(String(id)) || null; }
  all(kind = null) { return Object.freeze([...this.nodes.values()].filter((node) => !kind || node.kind === kind)); }
  descendants(id, options = {}) {
    const maximum = Math.max(1, Number(options.limit || 100_000));
    const output = [];
    const seen = new Set();
    const queue = [...(this.children.get(String(id)) || [])];
    while (queue.length && output.length < maximum) {
      const current = queue.shift();
      if (seen.has(current)) continue;
      seen.add(current);
      const node = this.nodes.get(current);
      if (node) output.push(node);
      for (const child of this.children.get(current) || []) queue.push(child);
    }
    return Object.freeze(output);
  }
  dependents(reference) { return Object.freeze([...(this.reverse.get(String(reference)) || [])].map((id) => this.nodes.get(id)).filter(Boolean)); }
  query(predicate) { return Object.freeze([...this.nodes.values()].filter(predicate)); }
  digest() { return sha256([...this.nodes.values()].map((node) => node.toJSON()).sort((a, b) => a.id.localeCompare(b.id))); }
  snapshot() {
    const counts = {};
    for (const node of this.nodes.values()) counts[node.kind] = (counts[node.kind] || 0) + 1;
    return deepFreeze({ sheetId: this.sheetId, owner: this.owner, sourceHash: this.sourceHash, revision: this.revision, counts, nodes: [...this.nodes.values()].map((node) => node.toJSON()) });
  }
}

export function tokenReferences(value) {
  const output = [];
  TOKEN_REFERENCE.lastIndex = 0;
  let match;
  while ((match = TOKEN_REFERENCE.exec(String(value || '')))) output.push(match[1]);
  return Object.freeze([...new Set(output)]);
}

export default StyleIR;
