'use strict';

import {
  SdspaRenderError,
} from '../errors/index.js';

const RAW_TEXT_ELEMENTS = new Set([
  'script',
  'style',
  'textarea',
  'title',
  'xmp',
  'iframe',
  'noembed',
  'noframes',
  'noscript',
]);

const VOID_ELEMENTS = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr',
]);

function findTagEnd(source, start) {
  let quote = null;

  for (
    let index = start;
    index < source.length;
    index += 1
  ) {
    const character = source[index];

    if (quote) {
      if (character === quote) {
        quote = null;
      }

      continue;
    }

    if (
      character === '"'
      || character === "'"
    ) {
      quote = character;
      continue;
    }

    if (character === '>') {
      return index;
    }
  }

  return -1;
}

function parseAttributes(
  openingTag,
  nameEnd,
) {
  const attributes = new Map();
  let index = nameEnd;

  while (index < openingTag.length) {
    while (
      index < openingTag.length
      && /[\s/>]/.test(openingTag[index])
    ) {
      index += 1;
    }

    if (
      index >= openingTag.length
      || openingTag[index] === '>'
    ) {
      break;
    }

    const start = index;

    while (
      index < openingTag.length
      && !/[\s=/>]/.test(openingTag[index])
    ) {
      index += 1;
    }

    const name = openingTag
      .slice(start, index)
      .toLowerCase();

    if (!name) {
      index += 1;
      continue;
    }

    while (
      index < openingTag.length
      && /\s/.test(openingTag[index])
    ) {
      index += 1;
    }

    let value = '';

    if (openingTag[index] === '=') {
      index += 1;

      while (
        index < openingTag.length
        && /\s/.test(openingTag[index])
      ) {
        index += 1;
      }

      const quote =
        openingTag[index] === '"'
        || openingTag[index] === "'"
          ? openingTag[index++]
          : null;

      const valueStart = index;

      if (quote) {
        while (
          index < openingTag.length
          && openingTag[index] !== quote
        ) {
          index += 1;
        }

        value = openingTag.slice(
          valueStart,
          index,
        );

        if (openingTag[index] === quote) {
          index += 1;
        }
      } else {
        while (
          index < openingTag.length
          && !/[\s>]/.test(openingTag[index])
        ) {
          index += 1;
        }

        value = openingTag.slice(
          valueStart,
          index,
        );
      }
    }

    /*
     * Match browser behavior: the first duplicate
     * attribute is authoritative.
     */
    if (!attributes.has(name)) {
      attributes.set(name, value);
    }
  }

  return attributes;
}

function readTag(source, start) {
  const end = findTagEnd(
    source,
    start + 1,
  );

  if (end === -1) {
    return null;
  }

  let index = start + 1;

  while (
    index < end
    && /\s/.test(source[index])
  ) {
    index += 1;
  }

  const closing =
    source[index] === '/';

  if (closing) {
    index += 1;

    while (
      index < end
      && /\s/.test(source[index])
    ) {
      index += 1;
    }
  }

  const nameStart = index;

  while (
    index < end
    && /[A-Za-z0-9:_-]/.test(
      source[index],
    )
  ) {
    index += 1;
  }

  if (index === nameStart) {
    return {
      start,
      end: end + 1,
      kind: 'declaration',
    };
  }

  const name = source
    .slice(nameStart, index)
    .toLowerCase();

  const openingTag = source.slice(
    start,
    end + 1,
  );

  return {
    start,
    end: end + 1,
    name,
    closing,

    selfClosing:
      !closing
      && /\/\s*>$/.test(openingTag),

    attributes:
      closing
        ? null
        : parseAttributes(
            openingTag,
            index - start,
          ),
  };
}

function findRawTextClose(
  source,
  lowercaseSource,
  name,
  from,
) {
  const needle = `</${name}`;
  let cursor = from;

  while (cursor < source.length) {
    const start =
      lowercaseSource.indexOf(
        needle,
        cursor,
      );

    if (start === -1) {
      return null;
    }

    const boundary =
      lowercaseSource[
        start + needle.length
      ];

    if (
      boundary === undefined
      || /[\s>]/.test(boundary)
    ) {
      const end = findTagEnd(
        source,
        start + 2,
      );

      return end === -1
        ? null
        : {
            start,
            end: end + 1,
          };
    }

    cursor =
      start + needle.length;
  }

  return null;
}

function skipSpecialMarkup(
  source,
  start,
) {
  if (
    source.startsWith(
      '<!--',
      start,
    )
  ) {
    const end = source.indexOf(
      '-->',
      start + 4,
    );

    return end === -1
      ? source.length
      : end + 3;
  }

  if (
    source.startsWith(
      '<![CDATA[',
      start,
    )
  ) {
    const end = source.indexOf(
      ']]>',
      start + 9,
    );

    return end === -1
      ? source.length
      : end + 3;
  }

  if (
    source[start + 1] === '!'
    || source[start + 1] === '?'
  ) {
    const end = findTagEnd(
      source,
      start + 2,
    );

    return end === -1
      ? source.length
      : end + 1;
  }

  return null;
}




/**
 * Extract the inner HTML of an id-selected element.
 *
 * Raw-text content is skipped as content, not interpreted
 * as surrounding document markup. Nested matching element
 * names are balanced before the target is closed.
 */
// export function extractElementInner1(
//   html,
//   selector,
//   options = {},
// ) {
//   const source = String(html ?? '');

//   const requested = String(
//     selector ?? '',
//   ).trim();

//   if (!requested.startsWith('#')) {
//     return null;
//   }

//   const targetId =
//     requested.slice(1);

//   if (!targetId) {
//     return null;
//   }

//   const lowercaseSource =
//     source.toLowerCase();

//   const maxTags = Math.max(
//     1,
//     Number(options.maxTags)
//       || 250_000,
//   );

//   let cursor = 0;
//   let tags = 0;
//   let target = null;
//   let depth = 0;

//   while (cursor < source.length) {
//     const start = source.indexOf(
//       '<',
//       cursor,
//     );

//     if (start === -1) {
//       break;
//     }

//     const specialEnd =
//       skipSpecialMarkup(
//         source,
//         start,
//       );

//     if (specialEnd != null) {
//       cursor = specialEnd;
//       continue;
//     }

//     const tag = readTag(
//       source,
//       start,
//     );

//     if (!tag) {
//       break;
//     }

//     cursor = tag.end;

//     if (
//       tag.kind === 'declaration'
//     ) {
//       continue;
//     }

//     tags += 1;

//     if (tags > maxTags) {
//       throw new SdspaRenderError(
//         `SDSPA HTML extraction exceeded ${maxTags} tags.`,
//         {
//           code:
//             'SDSPA_HTML_TAG_LIMIT_EXCEEDED',

//           details: {
//             selector:
//               requested,

//             maxTags,
//           },
//         },
//       );
//     }

//     if (!target) {
//       if (
//         !tag.closing
//         && tag.attributes
//           ?.get('id') === targetId
//       ) {
//         target = tag;
//         depth = 1;

//         if (
//           tag.selfClosing
//           || VOID_ELEMENTS.has(tag.name)
//         ) {
//           return '';
//         }

//         if (
//           RAW_TEXT_ELEMENTS.has(
//             tag.name,
//           )
//         ) {
//           const closing =
//             findRawTextClose(
//               source,
//               lowercaseSource,
//               tag.name,
//               tag.end,
//             );

//           return closing
//             ? source.slice(
//                 tag.end,
//                 closing.start,
//               )
//             : null;
//         }
//       }
//     } else if (
//       tag.name === target.name
//     ) {
//       if (tag.closing) {
//         depth -= 1;

//         if (depth === 0) {
//           return source.slice(
//             target.end,
//             tag.start,
//           );
//         }
//       } else if (
//         !tag.selfClosing
//         && !VOID_ELEMENTS.has(
//           tag.name,
//         )
//       ) {
//         depth += 1;
//       }
//     }

//     /*
//      * A literal </main>, </div>, or other document
//      * tag inside script/style/source payloads must
//      * not participate in target balancing.
//      */
//     if (
//       !tag.closing
//       && RAW_TEXT_ELEMENTS.has(
//         tag.name,
//       )
//     ) {
//       const closing =
//         findRawTextClose(
//           source,
//           lowercaseSource,
//           tag.name,
//           tag.end,
//         );

//       if (!closing) {
//         break;
//       }

//       cursor = closing.end;
//     }
//   }

//   return null;
// }

// export default Object.freeze({
//   extractElementInner,
// });


function normalizeSelector(
  selector,
) {
  const requested = String(
    selector ?? '',
  ).trim();

  if (!requested) {
    return null;
  }

  if (requested.startsWith('#')) {
    const id = requested.slice(1);

    return id
      ? {
          selector:
            requested,

          id,

          tag:
            null,
        }
      : null;
  }

  if (
    /^[A-Za-z][A-Za-z0-9:_-]*$/
      .test(requested)
  ) {
    const tag =
      requested.toLowerCase();

    return {
      selector:
        tag,

      id:
        null,

      tag,
    };
  }

  return null;
}

function matchesTarget(
  tag,
  target,
) {
  if (
    tag.closing
    || tag.kind === 'declaration'
  ) {
    return false;
  }

  if (
    target.id
    && tag.attributes
      ?.get('id') !== target.id
  ) {
    return false;
  }

  if (
    target.tag
    && tag.name !== target.tag
  ) {
    return false;
  }

  return Boolean(
    target.id
    || target.tag,
  );
}

function createBounds(
  target,
  opening,
  closing = null,
) {
  const closeStart =
    closing?.start
    ?? opening.end;

  const closeEnd =
    closing?.end
    ?? opening.end;

  return Object.freeze({
    selector:
      target.selector,

    tagName:
      opening.name,

    openStart:
      opening.start,

    openEnd:
      opening.end,

    innerStart:
      opening.end,

    innerEnd:
      closeStart,

    closeStart,

    closeEnd,

    selfClosing:
      !closing,
  });
}

/**
 * Locate an HTML element structurally.
 *
 * Supported selectors:
 *
 * - #app
 * - #rn-layout
 * - body
 * - head
 * - html
 * - title
 *
 * Raw-text elements are skipped using browser-compatible
 * closing-element semantics, so source-code examples inside
 * script, style, textarea, and related elements cannot be
 * mistaken for surrounding document structure.
 */
export function findElementBounds(
  html,
  selector,
  options = {},
) {
  const source =
    String(html ?? '');

  const requested =
    normalizeSelector(selector);

  if (!requested) {
    return null;
  }

  const lowercaseSource =
    source.toLowerCase();

  const maxTags = Math.max(
    1,
    Number(options.maxTags)
      || 250_000,
  );

  let cursor = 0;
  let tags = 0;
  let target = null;
  let depth = 0;

  while (cursor < source.length) {
    const start = source.indexOf(
      '<',
      cursor,
    );

    if (start === -1) {
      break;
    }

    const specialEnd =
      skipSpecialMarkup(
        source,
        start,
      );

    if (specialEnd != null) {
      cursor = specialEnd;
      continue;
    }

    const tag = readTag(
      source,
      start,
    );

    if (!tag) {
      break;
    }

    cursor = tag.end;

    if (
      tag.kind === 'declaration'
    ) {
      continue;
    }

    tags += 1;

    if (tags > maxTags) {
      throw new SdspaRenderError(
        `SDSPA HTML scanning exceeded ${maxTags} tags.`,
        {
          code:
            'SDSPA_HTML_TAG_LIMIT_EXCEEDED',

          details: {
            selector:
              requested.selector,

            maxTags,
          },
        },
      );
    }

    if (!target) {
      if (
        matchesTarget(
          tag,
          requested,
        )
      ) {
        target = tag;

        /*
         * Raw-text syntax overrides the visual "/>" marker.
         * In HTML, a script element does not become a normal
         * self-closing element merely because it ends in "/>".
         */
        if (
          RAW_TEXT_ELEMENTS.has(
            tag.name,
          )
        ) {
          const closing =
            findRawTextClose(
              source,
              lowercaseSource,
              tag.name,
              tag.end,
            );

          return closing
            ? createBounds(
                requested,
                tag,
                closing,
              )
            : null;
        }

        if (
          tag.selfClosing
          || VOID_ELEMENTS.has(
            tag.name,
          )
        ) {
          return createBounds(
            requested,
            tag,
            null,
          );
        }

        depth = 1;
      }
    } else if (
      tag.name === target.name
    ) {
      if (tag.closing) {
        depth -= 1;

        if (depth === 0) {
          return createBounds(
            requested,
            target,
            tag,
          );
        }
      } else if (
        !tag.selfClosing
        && !VOID_ELEMENTS.has(
          tag.name,
        )
      ) {
        depth += 1;
      }
    }

    /*
     * Ignore anything that resembles document markup inside
     * script/style/textarea and other raw-text containers.
     */
    if (
      !tag.closing
      && RAW_TEXT_ELEMENTS.has(
        tag.name,
      )
    ) {
      const closing =
        findRawTextClose(
          source,
          lowercaseSource,
          tag.name,
          tag.end,
        );

      if (!closing) {
        break;
      }

      cursor = closing.end;
    }
  }

  return null;
}

/**
 * Extract the exact inner HTML of an element.
 *
 * Existing #id extraction remains fully compatible, while
 * tag-name extraction is additive.
 */
export function extractElementInner(
  html,
  selector,
  options = {},
) {
  const source =
    String(html ?? '');

  const bounds =
    findElementBounds(
      source,
      selector,
      options,
    );

  if (!bounds) {
    return null;
  }

  return source.slice(
    bounds.innerStart,
    bounds.innerEnd,
  );
}

/**
 * Insert content immediately before the structural closing tag
 * of an element.
 *
 * When the requested element does not exist, the previous SDSPA
 * behavior is retained by appending the content to the document.
 */
export function injectBeforeElementClose(
  html,
  selector,
  content,
  options = {},
) {
  const source =
    String(html ?? '');

  const addition =
    String(content ?? '');

  if (!addition) {
    return source;
  }

  const bounds =
    findElementBounds(
      source,
      selector,
      options,
    );

  if (
    !bounds
    || bounds.selfClosing
  ) {
    return options.appendWhenMissing === false
      ? source
      : `${source}${addition}`;
  }

  return (
    source.slice(
      0,
      bounds.closeStart,
    )
    + addition
    + source.slice(
      bounds.closeStart,
    )
  );
}

export default Object.freeze({
  findElementBounds,
  extractElementInner,
  injectBeforeElementClose,
});