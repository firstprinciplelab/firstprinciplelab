'use strict';

export class EditorConflictAnalyzer {
  analyze(input = {}) {
    const document = input.document || {};
    const operation = input.operation || {};
    const currentVersion = Number(document.version || 0);
    const baseVersion = Number(operation.baseVersion ?? operation.version ?? currentVersion);
    const blockId = operation.blockId || operation.targetId || operation.block?.id || null;
    const blocks = new Map((document.blocks || []).map((block) => [String(block.id), block]));
    if (operation.id && (document.meta?.recentOperationIds || []).includes(operation.id)) return result('duplicate', true, { operationId: operation.id });
    if (baseVersion === currentVersion) return result('current', true, { currentVersion, baseVersion });
    if (baseVersion > currentVersion) return result('client-ahead', false, { currentVersion, baseVersion, manual: true });
    if (blockId && !blocks.has(String(blockId)) && !['insert_block', 'replace_document'].includes(operation.type)) return result('target-missing', false, { currentVersion, baseVersion, blockId, manual: true });
    if (operation.type === 'update_block' || operation.type === 'set_block_text') return result('client-behind-rebase-possible', true, { currentVersion, baseVersion, blockId, replayRequired: true });
    if (operation.type === 'insert_block') return result('client-behind-insert-rebase', true, { currentVersion, baseVersion, replayRequired: true });
    if (operation.type === 'remove_block' || operation.type === 'replace_document') return result('client-behind-destructive', false, { currentVersion, baseVersion, blockId, manual: true });
    return result('client-behind-unknown', false, { currentVersion, baseVersion, manual: true });
  }
}
function result(classification, safe, details) { return Object.freeze({ classification, safe, ...details }); }
export default EditorConflictAnalyzer;
