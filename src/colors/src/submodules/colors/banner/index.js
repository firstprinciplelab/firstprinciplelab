'use strict';

import { huePresets } from './oklch.js';
import { visibleWidth, segmentGraphemes } from './width.js';
import { bannerEffects } from './effects.js';

// Compact built-in font. Unknown characters intentionally fall back to a
// one-line glyph so the renderer remains total for arbitrary Unicode input.
const BLOCK_FONT = Object.freeze({
  A: ['  ██  ', ' ████ ', '██  ██', '██████', '██  ██', '██  ██'],
  B: ['████ ', '██ ██', '████ ', '██ ██', '██ ██', '████ '],
  C: [' ████', '██   ', '██   ', '██   ', '██   ', ' ████'],
  D: ['████ ', '██ ██', '██ ██', '██ ██', '██ ██', '████ '],
  E: ['█████', '██   ', '███  ', '██   ', '██   ', '█████'],
  N: ['██  ██', '███ ██', '██████', '██ ███', '██  ██', '██  ██'],
  O: [' ████ ', '██  ██', '██  ██', '██  ██', '██  ██', ' ████ '],
  R: ['████ ', '██ ██', '████ ', '██ ██', '██ ██', '██ ██'],
  W: ['██   ██', '██   ██', '██ █ ██', '███ ███', '███████', '██   ██'],
});

function renderChar(character) {
  const upper = String(character).toUpperCase();
  return BLOCK_FONT[upper] || [String(character)];
}

function alignRows(rows, align) {
  const widest = Math.max(0, ...rows.map((row) => visibleWidth(row)));
  return rows.map((row) => {
    const width = visibleWidth(row);
    if (align === 'center') return `${' '.repeat(Math.max(0, Math.floor((widest - width) / 2)))}${row}`;
    if (align === 'right') return `${' '.repeat(Math.max(0, widest - width))}${row}`;
    return row;
  });
}

/**
 * Render a zero-dependency ASCII banner.
 * Existing options remain valid; effects and gradients are now lifecycle-free
 * and safe for empty or arbitrary Unicode input.
 */
export function banner(text, opts = {}) {
  const source = String(text ?? '');
  if (!source) return '';

  const {
    gradient: gradientGenerator = huePresets.rawnode_rainbow(),
    padding = 1,
    align = 'left',
    effect = null,
    effectOptions = {},
  } = opts;

  const letters = segmentGraphemes(source).map(renderChar);
  const height = Math.max(1, ...letters.map((letter) => letter.length));
  const rows = Array.from({ length: height }, () => '');

  for (let row = 0; row < height; row++) {
    for (const letter of letters) {
      const fallbackWidth = visibleWidth(letter[0] || ' ');
      rows[row] += `${letter[row] ?? ' '.repeat(fallbackWidth)} `;
    }
  }

  let outputRows = alignRows(rows, align);
  if (gradientGenerator && typeof gradientGenerator.apply === 'function') {
    outputRows = outputRows.map((row) => gradientGenerator.apply(row));
  }

  if (effect && typeof bannerEffects[effect] === 'function') {
    outputRows = bannerEffects[effect](outputRows, effectOptions);
  }

  const verticalPadding = Math.max(0, Number(padding) | 0);
  if (verticalPadding) {
    outputRows = [
      ...Array.from({ length: verticalPadding }, () => ''),
      ...outputRows,
      ...Array.from({ length: verticalPadding }, () => ''),
    ];
  }

  return outputRows.join('\n');
}

export const bannerPresets = Object.freeze({
  rawnode: (text) => banner(text, { gradient: huePresets.rawnode_rainbow() }),
  rainbow: (text) => banner(text, { gradient: huePresets.rainbow() }),
  fire: (text) => banner(text, { gradient: huePresets.magma() }),
  sunset: (text) => banner(text, { gradient: huePresets.aurora() }),
});

export default banner;
