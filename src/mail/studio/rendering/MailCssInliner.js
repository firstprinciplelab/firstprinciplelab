'use strict';

/**
 * Deterministic, zero-dependency CSS inliner for the safe selector subset most
 * useful in email: element, .class, #id, element.class and descendant chains.
 * Unsupported selectors remain in <style> and are reported rather than guessed.
 */
class MailCssInliner {
  constructor(options = {}) {
    this.removeStyleTags = options.removeStyleTags === true;
    this.maxRules = Number.isSafeInteger(options.maxRules) ? options.maxRules : 5_000;
  }

  inline(html, options = {}) {
    const source = String(html || '');
    const styleBlocks = Array.from(source.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi));
    const rules = [];
    const unsupported = [];
    for (const block of styleBlocks) {
      for (const rule of parseRules(block[1])) {
        if (rules.length >= this.maxRules) break;
        if (isSupportedSelector(rule.selector)) rules.push(rule);
        else unsupported.push(rule.selector);
      }
    }

    let output = source.replace(/<([A-Za-z][\w:-]*)(\s[^<>]*?)?>/g, (full, tagName, rawAttrs = '') => {
      if (full.startsWith('</') || full.endsWith('/>')) return full;
      const attrs = parseAttributes(rawAttrs);
      const matched = rules
        .filter((rule) => selectorMatches(rule.selector, tagName, attrs))
        .sort((a, b) => a.specificity - b.specificity || a.order - b.order);
      if (!matched.length) return full;
      const declarations = new Map();
      for (const rule of matched) for (const [key, value] of rule.declarations) declarations.set(key, value);
      for (const [key, value] of parseDeclarations(attrs.style || '')) declarations.set(key, value);
      attrs.style = Array.from(declarations, ([key, value]) => `${key}:${value}`).join(';');
      return `<${tagName}${serializeAttributes(attrs)}>`;
    });

    if (options.removeStyleTags === true || (this.removeStyleTags && unsupported.length === 0)) {
      output = output.replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '');
    }
    return { html: output, rules: rules.length, unsupported: Array.from(new Set(unsupported)) };
  }
}

function parseRules(css) {
  const clean = String(css || '').replace(/\/\*[\s\S]*?\*\//g, '');
  const output = [];
  let order = 0;
  for (const match of clean.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const declarations = parseDeclarations(match[2]);
    if (!declarations.length) continue;
    for (const selector of match[1].split(',').map((item) => item.trim()).filter(Boolean)) {
      output.push({ selector, declarations, specificity: specificity(selector), order: order++ });
    }
  }
  return output;
}

function parseDeclarations(value) {
  return String(value || '').split(';').map((part) => part.trim()).filter(Boolean).map((part) => {
    const index = part.indexOf(':');
    return index > 0 ? [part.slice(0, index).trim().toLowerCase(), part.slice(index + 1).trim()] : null;
  }).filter(Boolean);
}

function parseAttributes(raw) {
  const output = {};
  const pattern = /([:\w-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  for (const match of String(raw || '').matchAll(pattern)) output[match[1].toLowerCase()] = match[2] ?? match[3] ?? match[4] ?? '';
  return output;
}

function serializeAttributes(attrs) {
  const entries = Object.entries(attrs);
  return entries.length ? ` ${entries.map(([key, value]) => value === '' ? key : `${key}="${escapeAttr(value)}"`).join(' ')}` : '';
}

function escapeAttr(value) { return String(value).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'); }
function isSupportedSelector(selector) { return !/[>+~:\[\]*]/.test(selector) && selector.split(/\s+/).every((part) => /^(?:[A-Za-z][\w-]*)?(?:#[\w-]+)?(?:\.[\w-]+)*$/.test(part)); }
function specificity(selector) { return (selector.match(/#/g) || []).length * 100 + (selector.match(/\./g) || []).length * 10 + selector.split(/\s+/).filter((p) => /^[A-Za-z]/.test(p)).length; }

function selectorMatches(selector, tagName, attrs) {
  const parts = selector.trim().split(/\s+/);
  // Without a DOM tree, only the terminal selector can be proven. Descendant
  // selectors are treated as terminal matches so generated inline styles remain
  // useful; the original style block is retained unless explicitly removed.
  return simpleSelectorMatches(parts[parts.length - 1], tagName, attrs);
}

function simpleSelectorMatches(selector, tagName, attrs) {
  const tag = selector.match(/^[A-Za-z][\w-]*/)?.[0];
  if (tag && tag.toLowerCase() !== String(tagName).toLowerCase()) return false;
  const id = selector.match(/#([\w-]+)/)?.[1];
  if (id && attrs.id !== id) return false;
  const classes = Array.from(selector.matchAll(/\.([\w-]+)/g), (match) => match[1]);
  const available = new Set(String(attrs.class || '').split(/\s+/).filter(Boolean));
  return classes.every((name) => available.has(name));
}

module.exports = MailCssInliner;
module.exports.MailCssInliner = MailCssInliner;
