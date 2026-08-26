'use strict';

import { deepFreeze, sha256 } from './support.js';

export class StyleDiffEngine {
  constructor(options = {}) {
    this.maxChanges = Math.max(1, Number(options.maxChanges || 100_000));
    this.replaceThreshold = Math.max(0, Math.min(1, Number(options.replaceThreshold ?? 0.45)));
  }

  diff(previous, next, options = {}) {
    if (!previous && !next) return emptyDiff();
    if (!previous) return deepFreeze({ kind: 'sheet-added', sheetId: next.sheetId, baseRevision: null, targetRevision: next.revision, added: [...next.nodes.values()], removed: [], updated: [], unchanged: 0, replaceRecommended: true, ratio: 1, identity: sha256(next.snapshot()) });
    if (!next) return deepFreeze({ kind: 'sheet-removed', sheetId: previous.sheetId, baseRevision: previous.revision, targetRevision: null, added: [], removed: [...previous.nodes.values()], updated: [], unchanged: 0, replaceRecommended: true, ratio: 1, identity: sha256(previous.snapshot()) });
    const added = [];
    const removed = [];
    const updated = [];
    let unchanged = 0;
    for (const [id, node] of next.nodes) {
      const before = previous.nodes.get(id);
      if (!before) added.push(node);
      else if (before.hash !== node.hash) updated.push(Object.freeze({ id, before, after: node }));
      else unchanged++;
      if (added.length + updated.length > this.maxChanges) throw limitError();
    }
    for (const [id, node] of previous.nodes) {
      if (!next.nodes.has(id)) removed.push(node);
      if (added.length + removed.length + updated.length > this.maxChanges) throw limitError();
    }
    const changed = added.length + removed.length + updated.length;
    const denominator = Math.max(1, previous.nodes.size, next.nodes.size);
    const ratio = changed / denominator;
    const replaceRecommended = options.forceReplace === true || ratio >= (options.replaceThreshold ?? this.replaceThreshold) || previous.sheetId !== next.sheetId;
    return deepFreeze({
      kind: changed ? 'sheet-changed' : 'unchanged',
      sheetId: next.sheetId,
      baseRevision: previous.revision,
      targetRevision: next.revision,
      added,
      removed,
      updated,
      unchanged,
      ratio,
      replaceRecommended,
      sourceChanged: previous.sourceHash !== next.sourceHash,
      identity: sha256({ sheetId: next.sheetId, base: previous.revision?.hash, target: next.revision?.hash, added: added.map((node) => node.id), removed: removed.map((node) => node.id), updated: updated.map((entry) => [entry.id, entry.before.hash, entry.after.hash]) }),
    });
  }
}

function emptyDiff() { return deepFreeze({ kind: 'unchanged', sheetId: null, baseRevision: null, targetRevision: null, added: [], removed: [], updated: [], unchanged: 0, ratio: 0, replaceRecommended: false, sourceChanged: false, identity: sha256('empty') }); }
function limitError() { return Object.assign(new RangeError('Style diff change limit exceeded.'), { code: 'CSS_STYLE_DIFF_LIMIT' }); }
export default StyleDiffEngine;
