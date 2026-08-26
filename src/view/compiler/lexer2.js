
'use strict';

// src/view/compiler/lexer2.js

export const CTX = {
  TEXT: 0,
  ATTR: 1
};

export const TYPES2 = {
  TEXT: 'text',
  RAW: 'raw',
  ESCAPED: 'escaped',
  DIRECTIVE: 'directive',
  COMMENT: 'comment',
  ATTR: 'attr' // NEW: grouped attribute token
};

function isIdentStart(ch) {
  return (ch >= 'A' && ch <= 'Z') || (ch >= 'a' && ch <= 'z') || ch === '_' || ch === '$';
}

function isIdent(ch) {
  return isIdentStart(ch) || (ch >= '0' && ch <= '9');
}

function isWS(ch) {
  return ch === ' ' || ch === '\n' || ch === '\r' || ch === '\t' || ch === '\f';
}

function findDirectiveEnd(src, atIdx) {
  let i = atIdx + 1;
  if (i >= src.length || !isIdentStart(src[i])) return null;

  const nameStart = i;
  i++;
  while (i < src.length && isIdent(src[i])) i++;
  const name = src.slice(nameStart, i);
  const nameEnd = i;

  // Blade/RNV allows optional whitespace between a directive name and its
  // argument list: `@if (condition)`, `@foreach (...)`, etc. Preserve the
  // whitespace as ordinary text for no-argument directives, but consume it
  // when a balanced argument list follows.
  while (i < src.length && isWS(src[i])) i++;
  if (src[i] !== '(') {
    return { end: nameEnd, name, args: null };
  }

  // Balanced parens with quote awareness
  let depth = 1;
  let j = i + 1;
  let quote = 0; // 0 | "'" | '"' | '`'

  while (j < src.length) {
    const ch = src[j];

    if (quote) {
      if (ch === '\\') { j += 2; continue; }
      if (ch === quote) quote = 0;
      j++;
      continue;
    }

    if (ch === "'" || ch === '"' || ch === '`') { quote = ch; j++; continue; }
    if (ch === '(') { depth++; j++; continue; }

    if (ch === ')') {
      depth--;
      if (depth === 0) {
        const args = src.slice(i + 1, j).trim();
        return { end: j + 1, name, args: args.length ? args : null };
      }
      j++;
      continue;
    }

    j++;
  }

  return { end: i, name, args: null };
}

function parseDirectiveChainCall(src, idx) {
  const isWS = (c) => c === ' ' || c === '\n' || c === '\r' || c === '\t' || c === '\f';

  let i = idx;
  while (i < src.length && isWS(src[i])) i++;

  if (src[i] !== '-' || src[i + 1] !== '>') return null;
  i += 2;

  while (i < src.length && isWS(src[i])) i++;

  if (i >= src.length || !isIdentStart(src[i])) return null;

  const nameStart = i;
  i++;
  while (i < src.length && isIdent(src[i])) i++;
  const method = src.slice(nameStart, i);

  while (i < src.length && isWS(src[i])) i++;

  // Require parentheses for now (fallback(...))
  if (src[i] !== '(') return { end: i, method, args: null };

  // Balanced parens with quote awareness
  let depth = 1;
  let j = i + 1;
  let quote = 0;

  while (j < src.length) {
    const ch = src[j];

    if (quote) {
      if (ch === '\\') { j += 2; continue; }
      if (ch === quote) quote = 0;
      j++;
      continue;
    }

    if (ch === "'" || ch === '"' || ch === '`') { quote = ch; j++; continue; }
    if (ch === '(') { depth++; j++; continue; }

    if (ch === ')') {
      depth--;
      if (depth === 0) {
        const args = src.slice(i + 1, j).trim();
        return { end: j + 1, method, args: args.length ? args : null };
      }
      j++;
      continue;
    }

    j++;
  }

  return null;
}


export function tokenize2(source) {
  const tokens = [];

  const pushText = (s) => {
    if (s) tokens.push({ type: TYPES2.TEXT, content: s });
  };

  const isWS = (c) => c === ' ' || c === '\n' || c === '\r' || c === '\t' || c === '\f';

  function scanTagEnd(src, start) {
    // HTML comment
    if (src.startsWith('<!--', start)) {
      const end = src.indexOf('-->', start + 4);
      return end === -1 ? -1 : end + 3;
    }

    // regular tag: find '>' outside quotes
    let i = start + 1;
    let q = 0;
    while (i < src.length) {
      const ch = src[i];
      if (q) {
        if (ch === q) q = 0;
        i++;
        continue;
      }
      if (ch === '"' || ch === "'") {
        q = ch;
        i++;
        continue;
      }
      if (ch === '>') return i + 1;
      i++;
    }
    return -1;
  }

  function parseAttrParts(val) {
    // parse {{ }} or {!! !!} or selected @directives within attribute values into parts
    const parts = [];
    const s = String(val ?? "");
    if (!s) return parts;

    // Only treat these as inline-attr directives to avoid breaking mailto:me@domain.com, etc.
    const INLINE = new Set(["asset", "mix"]);

    let i = 0;
    let textStart = 0;

    const pickNext = (from) => {
        const nextEsc = s.indexOf("{{", from);
        const nextRaw = s.indexOf("{!!", from);
        const nextComment = s.indexOf("{{--", from);
        const nextAt = s.indexOf("@", from);

        let idx = -1;
        let kind = null;

        const pick = (pos, k) => {
            if (pos !== -1 && (idx === -1 || pos < idx)) {
                idx = pos;
                kind = k;
            }
        };

        pick(nextComment, "comment");
        pick(nextRaw, "raw");
        pick(nextEsc, "esc");
        pick(nextAt, "dir");

        return { idx, kind };
    };

    while (i < s.length) {
        const { idx, kind } = pickNext(i);
        if (idx === -1) break;

        // Inline directives in attributes: @asset('...') and @mix('...')
        if (kind === "dir") {
            // Only treat exact directive-calls like "@asset(" / "@mix(" as dynamic;
            // otherwise "@something.com" (emails) stays plain text.
            if (s.startsWith("@asset(", idx) || s.startsWith("@mix(", idx)) {
                const info = findDirectiveEnd(s, idx);
                if (info && INLINE.has(info.name)) {
                    if (idx > textStart) parts.push({ t: "text", v: s.slice(textStart, idx) });

                    const args = info.args != null ? info.args : "";
                    const expr = info.name === "mix" ? `await mix(${args})` : `asset(${args})`;

                    parts.push({ t: "esc", expr });

                    i = info.end;
                    textStart = i;
                    continue;
                }
            }

            // Not an inline-attr directive → treat "@" as normal text and keep scanning
            i = idx + 1;
            continue;
        }

        // Blade-ish comments inside attributes: {{-- ... --}}
        if (kind === "comment") {
            const end = s.indexOf("--}}", idx + 4);
            if (end === -1) {
                // Unterminated comment; treat as text
                i = idx + 4;
                continue;
            }

            if (idx > textStart) parts.push({ t: "text", v: s.slice(textStart, idx) });
            i = end + 4;
            textStart = i;
            continue;
        }

        // Raw: {!! expr !!}
        if (kind === "raw") {
            const end = s.indexOf("!!}", idx + 3);
            if (end === -1) {
                i = idx + 3;
                continue;
            }

            if (idx > textStart) parts.push({ t: "text", v: s.slice(textStart, idx) });
            const expr = s.slice(idx + 3, end).trim();
            parts.push({ t: "raw", expr });

            i = end + 3;
            textStart = i;
            continue;
        }

        // Escaped: {{ expr }}
        if (kind === "esc") {
            const end = s.indexOf("}}", idx + 2);
            if (end === -1) {
                i = idx + 2;
                continue;
            }

            if (idx > textStart) parts.push({ t: "text", v: s.slice(textStart, idx) });
            const expr = s.slice(idx + 2, end).trim();
            parts.push({ t: "esc", expr });

            i = end + 2;
            textStart = i;
            continue;
        }
    }

    if (textStart < s.length) parts.push({ t: "text", v: s.slice(textStart) });
    return parts;
}



  function tokenizeTagChunk(chunk) {
    // For now we only produce ATTR tokens; rest is TEXT.
    const out = [];

    // comments / doctype / processing instructions / closing tags: keep verbatim
    if (
      chunk.startsWith('<!--') ||
      chunk.startsWith('<!') ||
      chunk.startsWith('<?') ||
      chunk.startsWith('</')
    ) {
      out.push({ type: TYPES2.TEXT, content: chunk });
      return out;
    }

    const len = chunk.length;
    let p = 1; // after '<'

    // tag name
    while (p < len && !isWS(chunk[p]) && chunk[p] !== '>' && chunk[p] !== '/') p++;
    let staticBuf = chunk.slice(0, p);

    const flushStatic = () => {
      if (staticBuf) out.push({ type: TYPES2.TEXT, content: staticBuf });
      staticBuf = '';
    };

    while (p < len) {
      // end
      if (chunk[p] === '>') {
        staticBuf += chunk.slice(p);
        break;
      }
      if (chunk[p] === '/' && chunk[p + 1] === '>') {
        staticBuf += chunk.slice(p);
        break;
      }

      // whitespace before next attr / blade insertion
      const wsStart = p;
      while (p < len && isWS(chunk[p])) p++;
      const ws = chunk.slice(wsStart, p);

      if (p >= len) {
        staticBuf += ws;
        break;
      }

      // Support `{{ ... }}` or `{!! ... !!}` inside tag (attribute-spread style)
      if (chunk.startsWith('{{--', p)) {
        const end = chunk.indexOf('--}}', p + 4);
        if (end === -1) break;
        staticBuf += ws; // keep spacing
        p = end + 4;
        continue;
      }
      if (chunk.startsWith('{{', p)) {
        const end = chunk.indexOf('}}', p + 2);
        if (end === -1) break;
        flushStatic();
        out.push({ type: TYPES2.TEXT, content: ws });
        out.push({ type: TYPES2.ESCAPED, content: chunk.slice(p + 2, end).trim(), ctx: CTX.ATTR });
        p = end + 2;
        continue;
      }
      if (chunk.startsWith('{!!', p)) {
        const end = chunk.indexOf('!!}', p + 3);
        if (end === -1) break;
        flushStatic();
        out.push({ type: TYPES2.TEXT, content: ws });
        out.push({ type: TYPES2.RAW, content: chunk.slice(p + 3, end).trim(), ctx: CTX.ATTR });
        p = end + 3;
        continue;
      }


      // directive
            // directive
      if (chunk[p] === '@') {
        const info = findDirectiveEnd(chunk, p);

        // In tag-attribute context we must avoid grabbing things like:
        //   <button @click="...">
        // But we DO want structural directives like:
        //   @if(...) ... @endif
        //   @auth ... @endauth
        //
        // Rule:
        //  - accept directives with (...) normally
        //  - additionally accept a small whitelist of no-arg directives (else/empty/default/break/continue/auth/guest/end*)
        if (info && info.end > p) {
          const lower = String(info.name || '').toLowerCase();

          const hasParensCall = (info.args !== null) && chunk[info.end - 1] === ')';
          const isNoArgBlade =
            (info.args === null) && (
              lower === 'else' ||
              lower === 'empty' ||
              lower === 'default' ||
              lower === 'break' ||
              lower === 'continue' ||
              lower === 'auth' ||
              lower === 'guest' ||
              lower === 'once' ||
              lower === 'endonce' ||
              lower.startsWith('end') // endif, endforeach, endcomponent, ...
            );

          if (hasParensCall || isNoArgBlade) {
            flushStatic();
            out.push({ type: TYPES2.TEXT, content: ws });
            out.push({ type: TYPES2.DIRECTIVE, name: info.name, args: info.args, ctx: CTX.ATTR });
            p = info.end;
            continue;
          }
        }
      }

      // if (chunk[p] === '@') {
      //   const info = findDirectiveEnd(chunk, p);

      //   // Only accept directive calls that actually have (...) and close properly.
      //   // Example: @class([...]) ✅
      //   // Example: @click="..." ❌ (no parentheses right after name)
      //   if (info && info.end > p && chunk[info.end - 1] === ')') {
      //     flushStatic();
      //     out.push({ type: TYPES2.TEXT, content: ws });
      //     out.push({ type: TYPES2.DIRECTIVE, name: info.name, args: info.args, ctx: CTX.ATTR });
      //     p = info.end;
      //     continue;
      //   }
      // }



      // attribute name
      const nameStart = p;
      while (
        p < len &&
        !isWS(chunk[p]) &&
        chunk[p] !== '=' &&
        chunk[p] !== '>' &&
        !(chunk[p] === '/' && chunk[p + 1] === '>')
      ) p++;
      const name = chunk.slice(nameStart, p);

      if (!name) {
        staticBuf += ws;
        continue;
      }

      // lookahead for '='
      let a = p;
      while (a < len && isWS(chunk[a])) a++;

      // boolean attribute. Do not consume the whitespace that follows
      // the attribute name; the next loop iteration must preserve it before
      // the next attribute or the closing `/>` / `>` token.
      if (chunk[a] !== '=') {
        staticBuf += ws + name;
        continue;
      }

      // parse value
      let v = a + 1;
      while (v < len && isWS(chunk[v])) v++;

      let quote = '';
      if (chunk[v] === '"' || chunk[v] === "'") {
        quote = chunk[v];
        v++;
      }

      const vStart = v;
      if (quote) {
        while (v < len && chunk[v] !== quote) v++;
      } else {
        while (
          v < len &&
          !isWS(chunk[v]) &&
          chunk[v] !== '>' &&
          !(chunk[v] === '/' && chunk[v + 1] === '>')
        ) v++;
      }

      const value = chunk.slice(vStart, v);
      if (quote && chunk[v] === quote) v++; // consume closing quote

      const isSpecial = name[0] === '@' || name[0] === ':';
      // const isDynamic = value.indexOf('{{') !== -1 || value.indexOf('{!!') !== -1 || value.indexOf('{{--') !== -1;
      const isDynamic =
    value.indexOf("{{") !== -1 ||
    value.indexOf("{!!") !== -1 ||
    value.indexOf("{{--") !== -1 ||
    value.indexOf("@asset(") !== -1 ||
    value.indexOf("@mix(") !== -1;


      if (!isSpecial && !isDynamic) {
        // keep verbatim
        staticBuf += ws + chunk.slice(nameStart, v);
        p = v;
        continue;
      }

      // emit ATTR token
      flushStatic();
      out.push({
        type: TYPES2.ATTR,
        pre: ws,
        name,
        value,
        quote,
        parts: isDynamic ? parseAttrParts(value) : null
      });

      p = v;
    }

    flushStatic();
    return out;
  }

  let i = 0;
  let last = 0;

  while (i < source.length) {
    // Blade comment
    if (source.startsWith('{{--', i)) {
      pushText(source.slice(last, i));
      const end = source.indexOf('--}}', i + 4);
      i = end === -1 ? source.length : end + 4;
      last = i;
      continue;
    }

    // HTML tag chunk
    if (source[i] === '<') {
      const end = scanTagEnd(source, i);
      if (end !== -1) {
        pushText(source.slice(last, i));
        const chunk = source.slice(i, end);
        tokens.push(...tokenizeTagChunk(chunk));
        i = end;
        last = i;
        continue;
      }
    }

    // normal echos (outside tag chunks)
    if (source.startsWith('{!!', i)) {
      pushText(source.slice(last, i));
      const end = source.indexOf('!!}', i + 3);
      if (end === -1) break;
      tokens.push({ type: TYPES2.RAW, content: source.slice(i + 3, end).trim(), ctx: CTX.TEXT });
      i = end + 3;
      last = i;
      continue;
    }
    if (source.startsWith('{{', i)) {
      pushText(source.slice(last, i));
      const end = source.indexOf('}}', i + 2);
      if (end === -1) break;
      tokens.push({ type: TYPES2.ESCAPED, content: source.slice(i + 2, end).trim(), ctx: CTX.TEXT });
      i = end + 2;
      last = i;
      continue;
    }

    // directives only outside tags (since tags are chunked above)
       // directives only outside tags (since tags are chunked above)
    if (source[i] === '@') {
      const info = findDirectiveEnd(source, i);
      if (info) {
        // @verbatim ... @endverbatim => raw passthrough, do not tokenize inside
        if (info.name === 'verbatim') {
          const endPos = source.indexOf('@endverbatim', info.end);
          if (endPos !== -1) {
            pushText(source.slice(last, i));
            const inner = source.slice(info.end, endPos);
            if (inner) tokens.push({ type: TYPES2.TEXT, content: inner });

            const endInfo = findDirectiveEnd(source, endPos);
            i = endInfo ? endInfo.end : (endPos + '@endverbatim'.length);
            last = i;
            continue;
          }
          // No closing marker => fall through to normal directive behavior
        }

        // @docscode ... @enddocscode => keep directives, but treat inner as raw TEXT
        if (info.name === 'docscode') {
          const endPos = source.indexOf('@enddocscode', info.end);
          if (endPos !== -1) {
            pushText(source.slice(last, i));

            tokens.push({ type: TYPES2.DIRECTIVE, name: info.name, args: info.args });

            const inner = source.slice(info.end, endPos);
            if (inner) tokens.push({ type: TYPES2.TEXT, content: inner });

            const endInfo = findDirectiveEnd(source, endPos);
            if (endInfo) {
              tokens.push({ type: TYPES2.DIRECTIVE, name: endInfo.name, args: endInfo.args });
              i = endInfo.end;
              last = i;
              continue;
            }

            // If end directive parse fails, skip marker and continue anyway
            i = endPos + '@enddocscode'.length;
            last = i;
            continue;
          }
          // No closing marker => fall through to normal directive behavior
        }

        // normal directive token
        pushText(source.slice(last, i));
        tokens.push({ type: TYPES2.DIRECTIVE, name: info.name, args: info.args });
        i = info.end;
        last = i;
        continue;
      }
    }


    i++;
  }

  pushText(source.slice(last));
  return tokens;
}

// Keep old implementation around for quick bisects / comparison
export function tokenize2OLD(template) {
  const tokens = [];

  let i = 0;
  let lastTextStart = 0;

  // Minimal HTML context tracking (enough to prevent invalid markers in attrs)
  let inTag = false;
  let inAttrValue = false;
  let quote = 0; // 0 | "'" | '"'

  function curCtx() {
    return inAttrValue ? CTX.ATTR : CTX.TEXT;
  }

  while (i < template.length) {
    const ch = template[i];

    // Update HTML context state
    if (!inTag) {
      if (ch === '<') {
        inTag = true;
      }
    } else {
      // inTag
      if (inAttrValue) {
        if (quote) {
          if (ch === quote) {
            inAttrValue = false;
            quote = 0;
          }
        } else {
          // unquoted attr value ends on whitespace or '>'
          if (ch === '>' || ch === ' ' || ch === '\n' || ch === '\t' || ch === '\r') {
            inAttrValue = false;
          }
        }
      } else {
        if (ch === '>') {
          inTag = false;
        } else if (ch === '=') {
          // next non-ws begins attr value
          let j = i + 1;
          while (j < template.length) {
            const c = template[j];
            if (c !== ' ' && c !== '\n' && c !== '\t' && c !== '\r') break;
            j++;
          }
          const q = template[j];
          if (q === '"' || q === "'") {
            inAttrValue = true;
            quote = q;
            i = j; // jump to quote
          } else if (q && q !== '>') {
            inAttrValue = true;
            quote = 0; // unquoted
            i = j - 1; // continue from first val char
          }
        }
      }
    }

    // Blade tokens
    if (ch === '{') {
      // Comment
      if (template.startsWith('{{--', i)) {
        const end = template.indexOf('--}}', i + 4);
        if (end !== -1) {
          if (i > lastTextStart) {
            tokens.push({ type: TYPES2.TEXT, content: template.slice(lastTextStart, i), ctx: curCtx() });
          }
          tokens.push({ type: TYPES2.COMMENT, content: template.slice(i + 4, end).trim(), ctx: curCtx() });
          i = end + 4;
          lastTextStart = i;
          continue;
        }
      }

      // Raw echo
      if (template.startsWith('{!!', i)) {
        const end = template.indexOf('!!}', i + 3);
        if (end !== -1) {
          if (i > lastTextStart) {
            tokens.push({ type: TYPES2.TEXT, content: template.slice(lastTextStart, i), ctx: curCtx() });
          }
          tokens.push({ type: TYPES2.RAW, content: template.slice(i + 3, end).trim(), ctx: curCtx() });
          i = end + 3;
          lastTextStart = i;
          continue;
        }
      }

      // Escaped echo
      if (template.startsWith('{{', i)) {
        const end = template.indexOf('}}', i + 2);
        if (end !== -1) {
          if (i > lastTextStart) {
            tokens.push({ type: TYPES2.TEXT, content: template.slice(lastTextStart, i), ctx: curCtx() });
          }
          tokens.push({ type: TYPES2.ESCAPED, content: template.slice(i + 2, end).trim(), ctx: curCtx() });
          i = end + 2;
          lastTextStart = i;
          continue;
        }
      }
    }

        if (ch === '@') {
      const info = findDirectiveEnd(template, i);
      if (info) {
        if (i > lastTextStart) {
          tokens.push({ type: TYPES2.TEXT, content: template.slice(lastTextStart, i), ctx: curCtx() });
        }

        // Sugar: @island(...)->fallback(...)
        if (info.name === 'island') {
          const chain = parseDirectiveChainCall(template, info.end);
          if (chain && chain.method === 'fallback') {
            tokens.push({ type: TYPES2.DIRECTIVE, name: 'island', args: info.args, ctx: curCtx() });
            tokens.push({ type: TYPES2.DIRECTIVE, name: 'islandfallback', args: chain.args, ctx: curCtx() });
            tokens.push({ type: TYPES2.DIRECTIVE, name: 'endisland', args: null, ctx: curCtx() });

            i = chain.end;
            lastTextStart = i;
            continue;
          }
        }

        tokens.push({ type: TYPES2.DIRECTIVE, name: info.name, args: info.args, ctx: curCtx() });
        i = info.end;
        lastTextStart = i;
        continue;
      }
    }

    i++;
  }

  if (lastTextStart < template.length) {
    tokens.push({ type: TYPES2.TEXT, content: template.slice(lastTextStart), ctx: curCtx() });
  }

  return tokens;
}


