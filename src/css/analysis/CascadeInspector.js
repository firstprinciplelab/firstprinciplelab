'use strict';

import { SpecificityAnalyzer } from './SpecificityAnalyzer.js';

function originWeight(origin) { return { 'user-agent': 0, user: 1, author: 2, inline: 3 }[origin] ?? 2; }
function layerWeight(layer, order = []) { if (!layer) return order.length + 1; const index = order.indexOf(layer); return index === -1 ? order.length : index; }

export class CascadeInspector {
  constructor(options = {}) { this.specificity = options.specificity || new SpecificityAnalyzer(); }
  inspect(input = {}) {
    const property = String(input.property || '').trim();
    const candidates = (input.candidates || []).filter((entry) => !property || entry.property === property).map((entry, index) => {
      const score = this.specificity.analyze(entry.selector || entry.selectorText || '*').highest;
      return Object.freeze({ ...entry, sourceOrder: entry.sourceOrder ?? entry.order ?? index, specificity: score, origin: entry.origin || 'author', important: entry.important === true, layer: entry.layer || null });
    });
    const layerOrder = input.layerOrder || [];
    const ranked = candidates.slice().sort((left, right) => compareCascade(left, right, layerOrder));
    const winner = ranked.at(-1) || null;
    return Object.freeze({ property: property || null, winner, candidates: Object.freeze(ranked), explanation: winner ? explainWinner(winner, ranked, layerOrder) : 'No matching declaration candidates.' });
  }
}

function compareCascade(left, right, layers) {
  if (left.important !== right.important) return left.important ? 1 : -1;
  const origin = originWeight(left.origin) - originWeight(right.origin); if (origin) return origin;
  const layer = layerWeight(left.layer, layers) - layerWeight(right.layer, layers); if (layer) return layer;
  const a = left.specificity.a - right.specificity.a; if (a) return a;
  const b = left.specificity.b - right.specificity.b; if (b) return b;
  const c = left.specificity.c - right.specificity.c; if (c) return c;
  return left.sourceOrder - right.sourceOrder;
}
function explainWinner(winner, ranked, layers) { const losers = Math.max(0, ranked.length - 1); return `${winner.selector || winner.selectorText || '*'} wins for ${winner.property || 'the property'} over ${losers} competing declaration${losers === 1 ? '' : 's'} via ${winner.important ? '!important, ' : ''}origin=${winner.origin}, layer=${winner.layer || '(unlayered)'}, specificity=${winner.specificity.tuple.join('-')}, source-order=${winner.sourceOrder}.`; }

export default CascadeInspector;
