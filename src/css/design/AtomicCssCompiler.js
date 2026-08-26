'use strict';

import { createHash } from 'node:crypto';
import { declarationsFromObject, splitStyleObject, stableObject } from './StyleObject.js';

function digest(value) { return createHash('sha256').update(String(value)).digest('hex'); }
function safePrefix(value) { return String(value || 'rn').replace(/[^a-zA-Z0-9_-]/g, '-'); }
function stable(value) { return JSON.stringify(stableObject(value)); }

export class AtomicCssCompiler {
  constructor(options = {}) {
    this.prefix = safePrefix(options.prefix || 'rn-a');
    this.layer = options.layer || null;
    this.tokenResolver = options.tokenResolver || null;
    this.maxRules = Math.max(1, Number(options.maxRules || 100_000));
    this.rules = new Map();
    this.byClass = new Map();
    this.metrics = options.metrics || null;
    this.rejectDangerousUrls=options.rejectDangerousUrls===true;this.maxValueBytes=Math.max(32,Number(options.maxValueBytes||65536));
    this.frozen = false;
  }

  compile(style = {}, options = {}) {
    if (!style || typeof style !== 'object' || Array.isArray(style)) throw new TypeError('Atomic CSS style must be an object.');
    const classes = [];
    const created = [];
    this._walk(style, {
      selector: '&',
      atRules: [],
      classes,
      created,
      layer: options.layer ?? this.layer,
      tokenResolver: options.tokenResolver || this.tokenResolver,
    });
    return Object.freeze({
      className: classes.join(' '),
      classes: Object.freeze([...classes]),
      cssText: created.map((entry) => entry.cssText).join('\n'),
      created: Object.freeze(created.map((entry) => Object.freeze({ ...entry }))),
    });
  }

  _walk(style, context) {
    const { declarations, nested } = splitStyleObject(style);
    for (const declaration of declarationsFromObject(declarations, { tokenResolver: context.tokenResolver })) {
      const bytes=Buffer.byteLength(declaration.value);if(bytes>this.maxValueBytes)throw Object.assign(new RangeError('Atomic CSS value exceeds configured byte limit.'),{code:'CSS_ATOMIC_VALUE_LIMIT',details:{property:declaration.property,bytes,maxBytes:this.maxValueBytes}});if(this.rejectDangerousUrls&&/(?:javascript\s*:|expression\s*\(|behavior\s*:)/i.test(declaration.value))throw Object.assign(new Error('Atomic CSS value contains a denied executable construct.'),{code:'CSS_ATOMIC_DANGEROUS_VALUE',details:{property:declaration.property}});
      const signature = stable({ selector: context.selector, atRules: context.atRules, declaration, layer: context.layer });
      let entry = this.rules.get(signature);
      if (!entry) {
        if (this.frozen) throw Object.assign(new Error('Atomic CSS compiler is frozen.'), { code: 'CSS_ATOMIC_FROZEN' });
        if (this.rules.size >= this.maxRules) throw Object.assign(new RangeError('Atomic CSS rule limit exceeded.'), { code: 'CSS_ATOMIC_RULE_LIMIT' });
        const className = `${this.prefix}-${digest(signature).slice(0, 10)}`;
        const selector = context.selector.replaceAll('&', `.${className}`);
        let cssText = `${selector}{${declaration.property}:${declaration.value}}`;
        for (let index = context.atRules.length - 1; index >= 0; index--) cssText = `${context.atRules[index]}{${cssText}}`;
        if (context.layer) cssText = `@layer ${context.layer}{${cssText}}`;
        entry = Object.freeze({ signature, className, selector, property: declaration.property, value: declaration.value, atRules: Object.freeze([...context.atRules]), layer: context.layer, cssText });
        this.rules.set(signature, entry);
        this.byClass.set(className, entry);
        context.created.push(entry);
        this.metrics?.inc?.('atomic_rule_created_total');
        this.metrics?.gauge?.('atomic_rules', this.rules.size);
      } else this.metrics?.inc?.('atomic_rule_reused_total');
      context.classes.push(entry.className);
    }

    for (const [key, value] of Object.entries(nested)) {
      if (!value || typeof value !== 'object' || Array.isArray(value)) continue;
      if (key.startsWith('@')) this._walk(value, { ...context, atRules: [...context.atRules, key] });
      else {
        const selector = key.includes('&') ? key : key.startsWith(':') || key.startsWith('[') || key.startsWith('>') || key.startsWith('+') || key.startsWith('~') ? `&${key}` : `& ${key}`;
        this._walk(value, { ...context, selector: context.selector === '&' ? selector : selector.replaceAll('&', context.selector) });
      }
    }
  }

  cssText() { return [...this.rules.values()].map((entry) => entry.cssText).join('\n'); }
  get(className) { return this.byClass.get(String(className)) || null; }
  freeze() { this.frozen = true; return this; }
  snapshot() { return Object.freeze({ prefix: this.prefix, layer: this.layer, count: this.rules.size, frozen: this.frozen, rules: Object.freeze([...this.rules.values()].map((entry) => ({ ...entry, atRules: [...entry.atRules] }))) }); }
}

export default AtomicCssCompiler;
