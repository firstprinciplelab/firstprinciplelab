'use strict';

function indexBlocks(document) {
  const map = new Map();
  for (const block of document?.blocks || []) map.set(String(block.id), block);
  return map;
}

export class DiffService {
  compare(before, after) {
    const left = indexBlocks(before);
    const right = indexBlocks(after);
    const added = [];
    const removed = [];
    const changed = [];

    for (const [id, block] of right) {
      if (!left.has(id)) added.push(block);
      else if (JSON.stringify(left.get(id)) !== JSON.stringify(block)) changed.push({ id, before: left.get(id), after: block });
    }
    for (const [id, block] of left) if (!right.has(id)) removed.push(block);

    const beforeOrder = (before?.blocks || []).map((block) => String(block.id));
    const afterOrder = (after?.blocks || []).map((block) => String(block.id));
    return {
      added,
      removed,
      changed,
      reordered: JSON.stringify(beforeOrder.filter((id) => right.has(id))) !== JSON.stringify(afterOrder.filter((id) => left.has(id))),
      titleChanged: before?.title !== after?.title,
      metaChanged: JSON.stringify(before?.meta || {}) !== JSON.stringify(after?.meta || {}),
      beforeVersion: Number(before?.version || 0),
      afterVersion: Number(after?.version || 0),
    };
  }
}
