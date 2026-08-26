
'use strict';

// src/view/compiler/lexer.js

/**
 * Token Types
 */
export const TYPES = {
  TEXT: 'text',
  RAW: 'raw',       
  ESCAPED: 'escaped', 
  DIRECTIVE: 'directive',
  COMMENT: 'comment' // 👈 NEW TYPE
};


// src/compiler/lexer2.js
export const TT = {
  Text: 1,
  EchoEsc: 2,     // {{ expr }}
  EchoRaw: 3,     // {!! expr !!}
  Dir: 4,         // @name(args?)
  Comment: 5,     // {{-- --}}
  TagOpen: 6,     // <div
  TagClose: 7,    // >
  TagEnd: 8,      // </div>
  AttrName: 9,    // class
  AttrValue: 10,  // "..."
  EOF: 99
};

export function lex(input) {
  // Single-pass state machine:
  // - text mode vs tag mode
  // - attr name/value
  // - quoted vs unquoted
  // - recognize Blade tokens anywhere
  //
  // Emits tokens with {t, v, start, end, line, col, ctx}
  // ctx: 0=textNode, 1=tag, 2=attrValue
  const out = [];
  // ... (implementation detail omitted here by design)
  return out;
}


/**
 * The Master Regex
 * Updated to capture comments FIRST so they aren't mistaken for echo statements.
 */
// 1. COMMENT: {{-- ... --}}
// 2. RAW: {!! ... !!}
// 3. ESCAPED: {{ ... }}
// 4. DIRECTIVE: @name(...)
const TOKEN_REGEX = /({{--[\s\S]*?--}})|({!![\s\S]*?!!})|({{[\s\S]*?}})|(@\w+(?:\((?:[^)(]+|\((?:[^)(]+|\([^)(]*\))*\))*\))?)/g;

const DIRECTIVE_PARTS_REGEX = /^@(\w+)(?:\(([\s\S]*)\))?$/;

export function tokenize(template) {
  const tokens = [];
  let lastIndex = 0;
  let match;

  // TOKEN_REGEX is global (/g). Make sure each tokenize() starts fresh.
  TOKEN_REGEX.lastIndex = 0;

  while ((match = TOKEN_REGEX.exec(template)) !== null) {
    const [fullMatch] = match;
    const index = match.index;

    // A. Capture preceding static text
    if (index > lastIndex) {
      tokens.push({
        type: TYPES.TEXT,
        content: template.slice(lastIndex, index)
      });
    }

    // B. Identify Token Type
    if (fullMatch.startsWith('{{--')) {
      tokens.push({
        type: TYPES.COMMENT,
        content: fullMatch.slice(4, -4).trim()
      });
      lastIndex = index + fullMatch.length;
      continue;
    }

    if (fullMatch.startsWith('{!!')) {
      tokens.push({
        type: TYPES.RAW,
        content: fullMatch.slice(3, -3).trim()
      });
      lastIndex = index + fullMatch.length;
      continue;
    }

    if (fullMatch.startsWith('{{')) {
      tokens.push({
        type: TYPES.ESCAPED,
        content: fullMatch.slice(2, -2).trim()
      });
      lastIndex = index + fullMatch.length;
      continue;
    }

    if (fullMatch.startsWith('@')) {
      const parts = fullMatch.match(DIRECTIVE_PARTS_REGEX);
      if (!parts) {
        tokens.push({ type: TYPES.TEXT, content: fullMatch });
        lastIndex = index + fullMatch.length;
        continue;
      }

      const name = parts[1];
      const args = parts[2] ? parts[2].trim() : null;

      // @verbatim ... @endverbatim => raw passthrough (drop markers, keep inner as TEXT)
      if (name === 'verbatim') {
        const contentStart = index + fullMatch.length;
        const endMarker = '@endverbatim';
        const endPos = template.indexOf(endMarker, contentStart);

        if (endPos !== -1) {
          const inner = template.slice(contentStart, endPos);
          if (inner) tokens.push({ type: TYPES.TEXT, content: inner });

          const nextIndex = endPos + endMarker.length;
          lastIndex = nextIndex;
          TOKEN_REGEX.lastIndex = nextIndex;
          continue;
        }

        // no end marker => fall through as a normal directive
      }

      // @docscode ... @enddocscode => keep directives, but treat inner as raw TEXT
      if (name === 'docscode') {
        tokens.push({ type: TYPES.DIRECTIVE, name, args });

        const contentStart = index + fullMatch.length;
        const endMarker = '@enddocscode';
        const endPos = template.indexOf(endMarker, contentStart);

        if (endPos !== -1) {
          const inner = template.slice(contentStart, endPos);
          if (inner) tokens.push({ type: TYPES.TEXT, content: inner });

          tokens.push({ type: TYPES.DIRECTIVE, name: 'enddocscode', args: null });

          const nextIndex = endPos + endMarker.length;
          lastIndex = nextIndex;
          TOKEN_REGEX.lastIndex = nextIndex;
          continue;
        }

        // no end marker => treat as a normal directive token only
        lastIndex = index + fullMatch.length;
        continue;
      }

      // Normal directive
      tokens.push({ type: TYPES.DIRECTIVE, name, args });
      lastIndex = index + fullMatch.length;
      continue;
    }

    lastIndex = index + fullMatch.length;
  }

  if (lastIndex < template.length) {
    tokens.push({
      type: TYPES.TEXT,
      content: template.slice(lastIndex)
    });
  }

  return tokens;
}
