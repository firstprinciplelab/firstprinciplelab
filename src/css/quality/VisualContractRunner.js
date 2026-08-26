'use strict';

import { VisualContract } from './VisualContract.js';
import { ContrastAnalyzer } from './ContrastAnalyzer.js';
import { FocusVisibilityAnalyzer } from './FocusVisibilityAnalyzer.js';
import { MotionPolicyAnalyzer } from './MotionPolicyAnalyzer.js';
import { ThemeCompletenessAnalyzer } from './ThemeCompletenessAnalyzer.js';
import { StyleBudget } from './StyleBudget.js';
import { deepFreeze } from '../intelligence/support.js';

export class VisualContractRunner {
  constructor(options = {}) {
    this.contrast = options.contrast || new ContrastAnalyzer();
    this.focus = options.focus || new FocusVisibilityAnalyzer();
    this.motion = options.motion || new MotionPolicyAnalyzer();
    this.themes = options.themes || new ThemeCompletenessAnalyzer();
    this.maxAssertions = Math.max(1, Number(options.maxAssertions || 100_000));
  }

  async run(contractInput, evidence = {}, context = {}) {
    const contract = contractInput instanceof VisualContract
      ? contractInput
      : new VisualContract(contractInput || {});
    if (contract.assertions.length > this.maxAssertions) {
      throw Object.assign(new RangeError('Visual contract assertion limit exceeded.'), {
        code: 'CSS_VISUAL_ASSERTION_LIMIT',
      });
    }

    const results = [];
    for (const assertion of contract.assertions) {
      let result;
      try {
        result = await this._assert(assertion, evidence, context);
      } catch (error) {
        result = {
          ok: false,
          error: {
            name: error.name,
            code: error.code || null,
            message: error.message,
          },
        };
      }
      results.push(Object.freeze({ assertion, ...result }));
    }

    const failed = results.filter((result) => !result.ok);
    const blocking = failed.filter((result) => result.assertion.severity === 'error');
    return deepFreeze({
      ok: blocking.length === 0,
      contract: contract.id,
      identity: contract.identity,
      results,
      failed,
      summary: {
        total: results.length,
        passed: results.length - failed.length,
        failed: failed.length,
        blocking: blocking.length,
      },
      context: { ...context },
    });
  }

  _assert(assertion, evidence) {
    const type = normalizeType(assertion.type || 'computed.equals');
    switch (type) {
      case 'computed.equals':
        return compare(
          valueAt(evidence.computed || {}, assertion.property || assertion.path),
          assertion.value ?? assertion.expected,
          assertion,
        );
      case 'computed.matches':
        return regex(
          valueAt(evidence.computed || {}, assertion.property || assertion.path),
          assertion.pattern ?? assertion.expected,
        );
      case 'token.equals':
        return compare(
          valueAt(evidence.tokens || {}, assertion.token || assertion.path),
          assertion.value ?? assertion.expected,
          assertion,
        );
      case 'layout.range':
        return range(valueAt(evidence.layout || {}, stripEvidencePrefix(assertion.path || assertion.property, 'layout')), assertion);
      case 'layout.no-overflow':
        return {
          ok: !evidence.layout?.overflowsX && !evidence.layout?.overflowsY,
          actual: { x: evidence.layout?.overflowsX, y: evidence.layout?.overflowsY },
        };
      case 'contrast.minimum': {
        const report = this.contrast.analyze(
          valueAt(evidence, assertion.foreground || 'foreground'),
          valueAt(evidence, assertion.background || 'background'),
          { minimum: assertion.minimum, largeText: assertion.largeText },
        );
        return { ok: report.ok, report };
      }
      case 'focus.visible': {
        const report = this.focus.analyze(evidence.focusStyle || evidence.computed || {}, assertion);
        return { ok: report.ok, report };
      }
      case 'motion.policy': {
        const report = this.motion.analyze(evidence.motionStyle || evidence.computed || {}, assertion);
        return { ok: report.ok, report };
      }
      case 'theme.complete': {
        const report = this.themes.analyze(evidence.baseTheme || {}, evidence.theme || {}, assertion);
        return { ok: report.ok, report };
      }
      case 'budget': {
        const report = new StyleBudget(assertion.maximums || assertion).evaluate(evidence.metrics || {});
        return { ok: report.ok, report };
      }
      default:
        throw Object.assign(new Error(`Unsupported visual assertion '${type}'.`), {
          code: 'CSS_VISUAL_ASSERTION_UNSUPPORTED',
        });
    }
  }
}

function normalizeType(value) {
  const type = String(value || '').trim().toLowerCase();
  if (type === 'equals') return 'computed.equals';
  if (type === 'matches') return 'computed.matches';
  if (type === 'range') return 'layout.range';
  if (type === 'no-overflow') return 'layout.no-overflow';
  return type;
}

function stripEvidencePrefix(path, prefix) {
  const value = String(path || '');
  return value.startsWith(`${prefix}.`) ? value.slice(prefix.length + 1) : value;
}

function valueAt(value, path) {
  if (!path) return value;
  return String(path).split('.').reduce((current, part) => current?.[part], value);
}

function compare(actual, expected, assertion) {
  const ok = assertion.loose === true ? actual == expected : actual === expected;
  return { ok, actual, expected };
}

function regex(actual, pattern) {
  const expression = pattern instanceof RegExp ? pattern : new RegExp(String(pattern));
  return { ok: expression.test(String(actual ?? '')), actual, pattern: String(expression) };
}

function range(actual, assertion) {
  const value = Number(actual);
  const minimum = assertion.min == null ? -Infinity : Number(assertion.min);
  const maximum = assertion.max == null ? Infinity : Number(assertion.max);
  return {
    ok: Number.isFinite(value) && value >= minimum && value <= maximum,
    actual: value,
    minimum,
    maximum,
  };
}

export default VisualContractRunner;
