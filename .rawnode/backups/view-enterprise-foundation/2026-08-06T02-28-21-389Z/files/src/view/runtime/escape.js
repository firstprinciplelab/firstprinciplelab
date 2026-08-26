
'use strict';

// src/view/runtime/escape.js 

/**
 * The lookup map for unsafe characters.
 * This is defined outside the function to avoid allocation on every call.
 */
const ESCAPE_MAP = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
};

/**
 * Pre-compiled regex to match any of the unsafe characters.
 * Global flag (g) allows us to replace all occurrences.
 */
const MATCH_UNSAFE_REGEX = /[&<>"']/g;

/**
 * Helper function for String.prototype.replace
 * @param {string} char - The matched unsafe character
 * @returns {string} The HTML entity
 */
function getEscapeReplacement(char) {
  return ESCAPE_MAP[char];
}

/**
 * Escapes unsafe characters in a string to prevent XSS.
 * * @param {any} str - The input to escape (will be coerced to string).
 * @returns {string} The escaped string.
 */
// export function escape(str) {
//   // 1. Handle null/undefined gracefully (optional, but good for stability)
//   if (str == null) return '';

//   // 2. Coerce input to string (in case the user passes a number or object)
//   const stringified = String(str);

export function escape(str) {
  // 1. Handle null/undefined gracefully (optional, but good for stability)
  if (str == null) return '';

  // 1.5 Fast-path for RawNode "safe html" objects (e.g., $attributes bag)
  if (typeof str === 'object') {
    // AttributesBag sets these markers; its toString() already escapes values safely.
    if (str.__rnSafeHtml === 1 || str.__rnAttrBag === 1) return String(str);

    // Optional generic safe hooks (future-proof)
    if (typeof str.toHtml === 'function') return String(str.toHtml());
    if (typeof str.toHTML === 'function') return String(str.toHTML());
  }

  // 2. Coerce input to string (in case the user passes a number or object)
  const stringified = String(str);


  // 3. Fast path: If no unsafe chars exist, return original string (avoids allocation)
  if (!MATCH_UNSAFE_REGEX.test(stringified)) {
    return stringified;
  }

  // 4. Reset lastIndex because .test() advances it when 'g' is used
  MATCH_UNSAFE_REGEX.lastIndex = 0;

  // 5. Perform replacement
  return stringified.replace(MATCH_UNSAFE_REGEX, getEscapeReplacement);
}


