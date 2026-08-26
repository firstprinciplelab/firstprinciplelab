
// ============================================================================
// SANITIZER + WIDTH ENGINE — ZERO DEPENDENCY
// ============================================================================

// ---------------------------------------------------------------------------
// 1. ANSI / OSC STRIPPER
// ---------------------------------------------------------------------------

// Matches CSI sequences (ESC [ ... letters)
const CSI =
  /\x1b\[[0-9;?]*[a-zA-Z]/g;

// Matches OSC-8 hyperlinks + OSC sequences: ESC ] ... BEL or ST
const OSC =
  /\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g;

// Matches other escape fragments
const ESC_MISC =
  /\x1b(?:[@-Z\\-_])/g;

/**
 * Remove *all* ANSI + OSC escape codes.
 * Safe for logs, DB storage, plain terminal, JSON, etc.
 */
export function stripANSI(input = "") {
  if (typeof input !== "string") return "";

  return input
    .replace(OSC, "")
    .replace(CSI, "")
    .replace(ESC_MISC, "");
}

/**
 * Sanitize unsafe escape fragments (keeps harmless text)
 * - Kills incomplete escape sequences
 * - Kills unbalanced OSC chunks
 * - Leaves valid ANSI clean
 */
export function sanitize(input = "") {
  if (typeof input !== "string") return "";

  let out = "";
  let i = 0;

  while (i < input.length) {
    const ch = input[i];

    if (ch !== "\x1b") {
      out += ch;
      i++;
      continue;
    }

    // ESC start → validate sequence
    const next = input[i + 1];

    // Skip broken ESC
    if (next === undefined) {
      i++;
      continue;
    }

    // CSI sequence ESC [
    if (next === "[") {
      const match = /^\x1b\[[0-9;?]*[a-zA-Z]/.exec(input.slice(i));
      if (match) {
        out += match[0]; // keep valid ANSI
        i += match[0].length;
        continue;
      }
      i++;
      continue;
    }

    // OSC sequence ESC ]
    if (next === "]") {
      const rest = input.slice(i);
      const match = /^\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/.exec(rest);

      if (match) {
        out += match[0]; // keep valid OSC if needed
        i += match[0].length;
        continue;
      }
      i++;
      continue;
    }

    // Other known single ESC types
    const miscMatch = /^\x1b[@-Z\\-_]/.exec(input.slice(i));
    if (miscMatch) {
      out += miscMatch[0];
      i += miscMatch[0].length;
      continue;
    }

    // Unknown ESC → skip
    i++;
  }

  return out;
}


// ============================================================================
// 2. WIDTH ENGINE — Unicode Accurate (Emoji + CJK + Combining + ZWJ)
// ============================================================================

// Combining ranges — same used by wcwidth
const COMBINING_RANGES = [
  [0x0300, 0x036F], // combining diacritics
  [0x1AB0, 0x1AFF],
  [0x1DC0, 0x1DFF],
  [0x20D0, 0x20FF],
  [0xFE20, 0xFE2F],
];

function isCombining(code) {
  for (const [a, b] of COMBINING_RANGES) {
    if (code >= a && code <= b) return true;
  }
  return false;
}

// East Asian wide ranges
const EAST_ASIAN_WIDE = [
  [0x1100, 0x115F],
  [0x2329, 0x232A],
  [0x2E80, 0xA4CF],
  [0xAC00, 0xD7A3],
  [0xF900, 0xFAFF],
  [0xFE10, 0xFE19],
  [0xFE30, 0xFE6F],
  [0xFF00, 0xFF60],
  [0xFFE0, 0xFFE6],
];

function isWide(code) {
  for (const [a, b] of EAST_ASIAN_WIDE) {
    if (code >= a && code <= b) return true;
  }
  return false;
}

/**
 * Full-width calculation
 * Handles:
 * - Emoji 👀 👨‍👩‍👧‍👦
 * - CJK
 * - Combining marks
 * - Zero-width joiners
 */
export function visibleWidth(str = "") {
  if (typeof str !== "string") return 0;

  // Remove ANSI first
  str = stripANSI(str);

  let width = 0;
  let i = 0;

  while (i < str.length) {
    const code = str.codePointAt(i);

    // Advance pointer by 1 or 2 depending on surrogate pair
    const size = code > 0xffff ? 2 : 1;

    // Zero-width joiner (ZWJ) keeps width unchanged
    if (code === 0x200d) {
      i += size;
      continue;
    }

    // Combining diacritic → no width
    if (isCombining(code)) {
      i += size;
      continue;
    }

    // Emoji block → width = 2
    if (code >= 0x1f300 && code <= 0x1faff) {
      width += 2;
      i += size;
      continue;
    }

    // East Asian wide → width = 2
    if (isWide(code)) {
      width += 2;
      i += size;
      continue;
    }

    // Control characters → width = 0
    if (code <= 0x1f || (code >= 0x7f && code <= 0x9f)) {
      i += size;
      continue;
    }

    // Default case → width = 1
    width += 1;
    i += size;
  }

  return width;
}
