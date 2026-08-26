'use strict';

import { splitTopLevel } from '../core/CssScanner.js';

export function specificity(selector) {
  const text = String(selector || '').trim();
  if (!text) return Object.freeze({ a: 0, b: 0, c: 0, value: 0, tuple: Object.freeze([0,0,0]), selector: text });
  const score = calculate(text);
  return Object.freeze({ ...score, value: score.a * 1_000_000 + score.b * 1_000 + score.c, tuple: Object.freeze([score.a, score.b, score.c]), selector: text });
}

function calculate(selector) {
  let a = 0, b = 0, c = 0;
  let text = stripStringsAndComments(selector);
  text = text.replace(/:where\(([^()]|\([^()]*\))*\)/g, '');
  text = text.replace(/:(?:is|not|has)\(([^()]|\([^()]*\))*\)/g, (full) => {
    const inner = full.slice(full.indexOf('(') + 1, -1);
    const best = splitTopLevel(inner).map(calculate).sort(compareScore).at(-1) || { a:0,b:0,c:0 };
    a += best.a; b += best.b; c += best.c; return '';
  });
  const ids = text.match(/#[A-Za-z_][\w-]*/g) || []; a += ids.length; text = text.replace(/#[A-Za-z_][\w-]*/g, '');
  const classes = text.match(/\.[A-Za-z_][\w-]*/g) || []; b += classes.length; text = text.replace(/\.[A-Za-z_][\w-]*/g, '');
  const attrs = text.match(/\[[^\]]+\]/g) || []; b += attrs.length; text = text.replace(/\[[^\]]+\]/g, '');
  const pseudoElements = text.match(/::[A-Za-z_-][\w-]*/g) || []; c += pseudoElements.length; text = text.replace(/::[A-Za-z_-][\w-]*/g, '');
  const pseudoClasses = text.match(/:(?!:)[A-Za-z_-][\w-]*(?:\([^)]*\))?/g) || []; b += pseudoClasses.length; text = text.replace(/:(?!:)[A-Za-z_-][\w-]*(?:\([^)]*\))?/g, '');
  const elements = text.split(/[\s>+~|]+/).map((part) => part.trim()).filter(Boolean).filter((part) => part !== '*' && !part.startsWith('&') && /^[A-Za-z][\w-]*(?:\|[A-Za-z*][\w-]*)?$/.test(part)); c += elements.length;
  return { a, b, c };
}
function stripStringsAndComments(value) { return String(value).replace(/\/\*[\s\S]*?\*\//g, '').replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, ''); }
function compareScore(left, right) { return left.a - right.a || left.b - right.b || left.c - right.c; }

export class SpecificityAnalyzer {
  analyze(selectorText) {
    const selectors = splitTopLevel(selectorText);
    const entries = selectors.map(specificity);
    const highest = entries.slice().sort(compareScore).at(-1) || specificity('');
    return Object.freeze({ selectors: Object.freeze(entries), highest, excessive: highest.a > 1 || highest.b > 5 || highest.c > 8 });
  }
  compare(left, right) { return compareScore(specificity(left), specificity(right)); }
}

export default SpecificityAnalyzer;
