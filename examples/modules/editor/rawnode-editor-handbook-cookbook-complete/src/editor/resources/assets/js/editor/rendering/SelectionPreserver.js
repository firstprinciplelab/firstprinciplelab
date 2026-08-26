'use strict';

function closestBlock(node) {
  const element = node?.nodeType === Node.ELEMENT_NODE ? node : node?.parentElement;
  return element?.closest?.('[data-block-id]') || null;
}

function textOffset(root, node, offset) {
  if (!root || !node) return 0;
  const range = document.createRange();
  try {
    range.setStart(root, 0);
    range.setEnd(node, offset);
    return range.toString().length;
  } catch {
    return 0;
  }
}

function pointAtOffset(root, target) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let remaining = Math.max(0, Number(target) || 0);
  let node = walker.nextNode();
  let last = null;

  while (node) {
    last = node;
    const length = node.nodeValue?.length || 0;
    if (remaining <= length) return { node, offset: remaining };
    remaining -= length;
    node = walker.nextNode();
  }

  if (last) return { node: last, offset: last.nodeValue?.length || 0 };
  const fallback = document.createTextNode('');
  root.appendChild(fallback);
  return { node: fallback, offset: 0 };
}

export function captureEditorSelection(shadowRoot) {
  if (!shadowRoot) return null;
  const active = shadowRoot.activeElement;

  if (active && (active instanceof HTMLTextAreaElement || active instanceof HTMLInputElement)) {
    const block = closestBlock(active);
    if (!block) return null;
    return {
      kind: 'input',
      blockId: block.dataset.blockId,
      role: active.dataset.rnEdit || active.tagName.toLowerCase(),
      start: active.selectionStart,
      end: active.selectionEnd,
      direction: active.selectionDirection,
      scrollTop: active.scrollTop,
      scrollLeft: active.scrollLeft,
    };
  }

  const selection = document.getSelection?.();
  if (!selection || selection.rangeCount === 0) return null;
  const anchorBlock = closestBlock(selection.anchorNode);
  const focusBlock = closestBlock(selection.focusNode);
  if (!anchorBlock || !focusBlock || anchorBlock !== focusBlock || !shadowRoot.contains(anchorBlock)) return null;

  const editable = anchorBlock.querySelector('[data-rn-edit="text"]');
  if (!editable || !editable.contains(selection.anchorNode) || !editable.contains(selection.focusNode)) return null;

  return {
    kind: 'content',
    blockId: anchorBlock.dataset.blockId,
    anchor: textOffset(editable, selection.anchorNode, selection.anchorOffset),
    focus: textOffset(editable, selection.focusNode, selection.focusOffset),
    backward: selection.anchorNode === selection.focusNode
      ? selection.anchorOffset > selection.focusOffset
      : false,
  };
}

export function restoreEditorSelection(shadowRoot, snapshot) {
  if (!shadowRoot || !snapshot?.blockId) return false;
  const selector = `[data-block-id="${CSS.escape(String(snapshot.blockId))}"]`;
  const block = shadowRoot.querySelector(selector);
  if (!block) return false;

  if (snapshot.kind === 'input') {
    const target = block.querySelector(`[data-rn-edit="${CSS.escape(String(snapshot.role || 'code'))}"]`)
      || block.querySelector('textarea,input');
    if (!target) return false;
    try {
      target.focus({ preventScroll: true });
      target.setSelectionRange(snapshot.start ?? 0, snapshot.end ?? snapshot.start ?? 0, snapshot.direction || 'none');
      target.scrollTop = snapshot.scrollTop || 0;
      target.scrollLeft = snapshot.scrollLeft || 0;
      return true;
    } catch {
      return false;
    }
  }

  const editable = block.querySelector('[data-rn-edit="text"]');
  if (!editable) return false;
  const anchor = pointAtOffset(editable, snapshot.anchor);
  const focus = pointAtOffset(editable, snapshot.focus);
  const selection = document.getSelection?.();
  if (!selection) return false;

  try {
    selection.removeAllRanges();
    if (typeof selection.setBaseAndExtent === 'function') {
      selection.setBaseAndExtent(anchor.node, anchor.offset, focus.node, focus.offset);
    } else {
      const range = document.createRange();
      range.setStart(anchor.node, anchor.offset);
      range.setEnd(focus.node, focus.offset);
      selection.addRange(range);
    }
    editable.focus({ preventScroll: true });
    return true;
  } catch {
    return false;
  }
}

export function selectionOffsetsForBlock(editable) {
  const selection = document.getSelection?.();
  if (!selection || selection.rangeCount === 0 || !editable) return null;
  if (!editable.contains(selection.anchorNode) || !editable.contains(selection.focusNode)) return null;
  return {
    from: Math.min(
      textOffset(editable, selection.anchorNode, selection.anchorOffset),
      textOffset(editable, selection.focusNode, selection.focusOffset),
    ),
    to: Math.max(
      textOffset(editable, selection.anchorNode, selection.anchorOffset),
      textOffset(editable, selection.focusNode, selection.focusOffset),
    ),
  };
}
