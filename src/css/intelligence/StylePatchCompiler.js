'use strict';

import { deepFreeze, sha256 } from './support.js';

export const STYLE_PATCH_OPERATION_TYPES = Object.freeze([
  'sheet.add', 'sheet.remove', 'sheet.replace',
  'rule.add', 'rule.remove', 'rule.replace',
  'declaration.set', 'declaration.remove',
  'token.set', 'token.remove', 'theme.activate',
  'owner.invalidate', 'release.apply', 'release.rollback',
]);

export class StylePatchCompiler {
  constructor(options = {}) {
    this.maxOperations = Math.max(1, Number(options.maxOperations || 10_000));
    this.preferReplace = options.preferReplace !== false;
  }

  compile(diff, context = {}) {
    if (!diff || diff.kind === 'unchanged') return deepFreeze({ operations: [], identity: sha256('empty-style-patch'), strategy: 'none' });
    const previous = context.previous || null;
    const next = context.next || null;
    const operations = [];
    let strategy = 'granular';
    if (diff.kind === 'sheet-added') operations.push(operation('sheet.add', { sheetId: next.sheetId, cssText: next.cssText, hash: next.sourceHash, owner: next.owner }));
    else if (diff.kind === 'sheet-removed') operations.push(operation('sheet.remove', { sheetId: previous.sheetId, hash: previous.sourceHash }));
    else if (this.preferReplace && diff.replaceRecommended) {
      strategy = 'replace';
      operations.push(operation('sheet.replace', { sheetId: next.sheetId, cssText: next.cssText, hash: next.sourceHash, owner: next.owner }));
    } else {
      for (const node of diff.removed) {
        if (node.kind === 'rule') operations.push(operation('rule.remove', { sheetId: node.sheetId, nodeId: node.id, selector: node.selector, order: node.order }));
        else if (node.kind === 'declaration') operations.push(operation('declaration.remove', { sheetId: node.sheetId, nodeId: node.id, ruleId: node.parentId, property: node.property, selector: node.selector }));
      }
      for (const node of diff.added) {
        if (node.kind === 'rule') operations.push(operation('rule.add', { sheetId: node.sheetId, nodeId: node.id, selector: node.selector, order: node.order, cssText: extractNodeCss(next, node) }));
        else if (node.kind === 'declaration') operations.push(operation('declaration.set', { sheetId: node.sheetId, nodeId: node.id, ruleId: node.parentId, selector: node.selector, property: node.property, value: node.value, important: node.important }));
      }
      for (const entry of diff.updated) {
        const node = entry.after;
        if (node.kind === 'rule') operations.push(operation('rule.replace', { sheetId: node.sheetId, nodeId: node.id, selector: node.selector, order: node.order, cssText: extractNodeCss(next, node) }));
        else if (node.kind === 'declaration') operations.push(operation('declaration.set', { sheetId: node.sheetId, nodeId: node.id, ruleId: node.parentId, selector: node.selector, property: node.property, value: node.value, important: node.important }));
      }
      if (!operations.length && diff.sourceChanged) {
        strategy = 'replace';
        operations.push(operation('sheet.replace', { sheetId: next.sheetId, cssText: next.cssText, hash: next.sourceHash, owner: next.owner }));
      }
    }
    if (operations.length > this.maxOperations) throw Object.assign(new RangeError('Style patch operation limit exceeded.'), { code: 'CSS_STYLE_PATCH_OPERATION_LIMIT' });
    return deepFreeze({
      sheetId: diff.sheetId,
      baseRevision: diff.baseRevision,
      targetRevision: diff.targetRevision,
      strategy,
      operations,
      identity: sha256({ base: diff.baseRevision?.hash || null, target: diff.targetRevision?.hash || null, operations }),
    });
  }
}

function operation(type, payload) {
  if (!STYLE_PATCH_OPERATION_TYPES.includes(type)) throw new TypeError(`Unsupported style patch operation '${type}'.`);
  return Object.freeze({ id: sha256({ type, payload }).slice(0, 32), type, ...payload });
}
function extractNodeCss(ir, node) {
  if (!ir || node.start == null || node.end == null) return null;
  return ir.cssText.slice(node.start, node.end);
}
export default StylePatchCompiler;
