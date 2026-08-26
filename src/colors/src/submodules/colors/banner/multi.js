'use strict';

import { banner } from './index.js';
import { bannerEffects } from './effects.js';
import { huePresets } from '../oklch/index.js';

export function bannerMulti(lines = [], opts = {}) {
  if (!Array.isArray(lines)) throw new TypeError('bannerMulti expects an array of strings.');
  if (!lines.length) return '';

  const {
    gradient = huePresets.rawnode_rainbow(),
    effect = null,
    effectOptions = {},
    align = 'left',
    padding = 1,
    lineGradientMode = 'row',
  } = opts;

  const blocks = lines.map((line) => banner(line, {
    ...opts,
    gradient: lineGradientMode === 'row' ? gradient : null,
    padding: 0,
    align,
    effect: null,
  }).split('\n'));

  let merged = blocks.flat();
  if (lineGradientMode === 'banner' && gradient && typeof gradient.apply === 'function') {
    merged = merged.map((line) => gradient.apply(line));
  }
  if (effect && typeof bannerEffects[effect] === 'function') {
    merged = bannerEffects[effect](merged, effectOptions);
  }

  const verticalPadding = Math.max(0, Number(padding) | 0);
  if (verticalPadding) {
    merged = [
      ...Array.from({ length: verticalPadding }, () => ''),
      ...merged,
      ...Array.from({ length: verticalPadding }, () => ''),
    ];
  }

  return merged.join('\n');
}

export default bannerMulti;
