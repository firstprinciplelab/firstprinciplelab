
'use strict';
import { createRequire as __createRequire } from 'node:module';
const require = __createRequire(import.meta.url);


function getColors() {
  try { return require('.../../colors'); } catch (e) { return null; }
}

/** Visible length with ANSI/emoji/combining safety */
function visibleLength(str) {
  const C = getColors();
  if (C && typeof C.visibleLength === 'function') return C.visibleLength(str);
  // Fallback (approx): strip simple ANSI & count code points
  const ansi = /\x1B\[[0-9;?]*[ -/]*[@-~]/g; // CSI/OSC-lite
  const s = String(str).replace(ansi, '');
  // naive width (not East-Asian aware), but safe fallback
  return [...s].length;
}

/** Safe slice by columns (delegates to Colors if present) */
function sliceVisible(str, cols) {
  const C = getColors();
  if (C && typeof C.sliceVisible === 'function') return C.sliceVisible(str, cols);
  const out = [];
  let count = 0;
  for (const ch of String(str)) {
    if (count >= cols) break;
    out.push(ch);
    count += 1;
  }
  return out.join('');
}

export default { visibleLength, sliceVisible };
