'use strict';

import { Buffer } from 'node:buffer';
import parse from '../parse/index.js';

const EFFECTS = Object.freeze({
  reset: { open: '0', close: '0', key: 'reset' },
  bold: { open: '1', close: '22', key: 'bold' },
  dim: { open: '2', close: '22', key: 'dim' },
  italic: { open: '3', close: '23', key: 'italic' },
  underline: { open: '4', close: '24', key: 'underline' },
  blink: { open: '5', close: '25', key: 'blink' },
  inverse: { open: '7', close: '27', key: 'inverse' },
  hidden: { open: '8', close: '28', key: 'hidden' },
  strikethrough: { open: '9', close: '29', key: 'strikethrough' },
  overline: { open: '53', close: '55', key: 'overline' },
});

const NAMED_COLORS = Object.freeze({
  black: 'black', red: 'red', green: 'green', yellow: 'yellow', blue: 'blue',
  magenta: 'magenta', cyan: 'cyan', white: 'white', gray: 'gray', grey: 'gray',
});

const BACKGROUND_ALIASES = Object.freeze({
  bgBlack: 'black', bgRed: 'red', bgGreen: 'green', bgYellow: 'yellow', bgBlue: 'blue',
  bgMagenta: 'magenta', bgCyan: 'cyan', bgWhite: 'white', bgGray: 'gray', bgGrey: 'gray',
});

let NODE_ID = 0;

function clampByte(value) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(0, Math.min(255, Math.round(n))) : 0;
}

function normalizeColor(color) {
  return Object.freeze({
    space: 'rgb',
    r: clampByte(color?.r),
    g: clampByte(color?.g),
    b: clampByte(color?.b),
    a: Number.isFinite(Number(color?.a)) ? Math.max(0, Math.min(1, Number(color.a))) : 1,
  });
}

function colorKey(color) { return `${color.r},${color.g},${color.b},${color.a}`; }

function effectOp(name) {
  const effect = EFFECTS[name];
  if (!effect) throw new TypeError(`Unknown RawNode Colors effect: ${name}`);
  return Object.freeze({
    kind: 'effect', key: effect.key, openCode: effect.open, closeCode: effect.close,
    describe: () => ({ kind: 'effect', key: effect.key, open: effect.open, close: effect.close }),
  });
}

function fgOp(colorSpec) {
  const color = normalizeColor(colorSpec);
  return Object.freeze({
    kind: 'fg', data: color, key: `fg:${colorKey(color)}`,
    describe: () => ({ kind: 'fg', rgb: { r: color.r, g: color.g, b: color.b }, alpha: color.a }),
  });
}

function bgOp(colorSpec) {
  const color = normalizeColor(colorSpec);
  return Object.freeze({
    kind: 'bg', data: color, key: `bg:${colorKey(color)}`,
    describe: () => ({ kind: 'bg', rgb: { r: color.r, g: color.g, b: color.b }, alpha: color.a }),
  });
}

function dedupReverse(closes) {
  const seen = new Set();
  const output = [];
  for (let index = closes.length - 1; index >= 0; index--) {
    if (!seen.has(closes[index])) { seen.add(closes[index]); output.push(closes[index]); }
  }
  return output.join('');
}

function normalizePipeline(pipeline) {
  if (!Array.isArray(pipeline) || pipeline.length < 2) return pipeline || [];
  let lastForeground = -1;
  let lastBackground = -1;
  const effectLast = new Map();
  for (let index = 0; index < pipeline.length; index++) {
    const operation = pipeline[index];
    if (operation.kind === 'fg') lastForeground = index;
    else if (operation.kind === 'bg') lastBackground = index;
    else if (operation.kind === 'effect') effectLast.set(operation.key, index);
  }
  return pipeline.filter((operation, index) => {
    if (operation.kind === 'fg') return index === lastForeground;
    if (operation.kind === 'bg') return index === lastBackground;
    if (operation.kind === 'effect') return effectLast.get(operation.key) === index;
    return true;
  });
}

function compilePipeline(pipeline, level, env, options = {}) {
  const effectiveLevel = Number(level);
  if (effectiveLevel === 0 || !pipeline?.length) return Object.freeze({ open: '', close: '', level: 0, ops: [] });
  const operations = options.optimize === true ? normalizePipeline(pipeline) : pipeline;
  const opens = [];
  const closes = [];
  for (const operation of operations) {
    if (operation.kind === 'effect') {
      opens.push(`\x1B[${operation.openCode}m`);
      closes.push(`\x1B[${operation.closeCode}m`);
    } else if (operation.kind === 'fg') {
      const sequence = env.degradeFG(effectiveLevel, operation.data, env.legacyMetrics);
      opens.push(sequence.open); closes.push(sequence.close);
    } else if (operation.kind === 'bg') {
      const sequence = env.degradeBG(effectiveLevel, operation.data, env.legacyMetrics);
      opens.push(sequence.open); closes.push(sequence.close);
    }
  }
  return Object.freeze({ open: opens.join(''), close: dedupReverse(closes), level: effectiveLevel, ops: operations });
}

function applyPipeline(text, pipeline, level, env, options = {}) {
  const input = options.sanitize === false ? String(text ?? '') : env.sanitize(text);
  if (Number(level) === 0 || !pipeline?.length) return input;
  const compiled = compilePipeline(pipeline, level, env, { optimize: options.optimize === true });
  return compiled.open + input + compiled.close;
}

function boundedSet(map, key, value, max) {
  map.set(key, value);
  if (Number(max) > 0 && map.size > Number(max)) map.delete(map.keys().next().value);
  return value;
}

function createStyleRoot(env) {
  if (!env || typeof env !== 'object') throw new TypeError('createStyleRoot(env) requires an environment object.');
  const namedColorCache = new Map();
  const dynamicLimit = env.dynamicStyleCacheSize || 256;
  const parseColor = (input) => normalizeColor(env.parseColor ? env.parseColor(input) : parse.parseColor(input));
  const namedColor = (name) => namedColorCache.get(name) || boundedSet(namedColorCache, name, parseColor(name), 64);

  function makeNode(pipeline) {
    const node = {
      id: ++NODE_ID,
      pipeline: Object.freeze(pipeline.slice()),
      namedChildren: new Map(),
      dynamicChildren: new Map(),
      compiled: new Array(4),
      fn: null,
    };

    const applier = function rawNodeStyleApplier(value, options = undefined) {
      const started = performance.now();
      try {
        let input = env.isStyledText?.(value)
          ? env.renderStyled(value, { target: 'ansi', level: options?.forceLevel })
          : env.sanitize(value);
        const level = env.getLevel(options && Object.prototype.hasOwnProperty.call(options, 'forceLevel') ? options.forceLevel : undefined);
        const before = env.hooks?.emitSync?.('beforeStyle', input, { level, pipeline: node.pipeline, builder: applier }) || [];
        for (const candidate of before) if (typeof candidate === 'string') input = candidate;
        if (level === 0 || node.pipeline.length === 0) return input;

        let compiled = node.compiled[level];
        if (!compiled) {
          env.metrics?.inc?.('compiled_style_cache_miss_total', { level });
          compiled = compilePipeline(node.pipeline, level, env, { optimize: env.optimizePipelines === true });
          node.compiled[level] = compiled;
        } else env.metrics?.inc?.('compiled_style_cache_hit_total', { level });

        if (level < 3 && node.pipeline.some((operation) => operation.kind === 'fg' || operation.kind === 'bg')) {
          env.metrics?.recordDegrade?.(3, level);
          env.hooks?.emitSync?.('onDegrade', { from: 3, to: level, pipeline: node.pipeline });
        }
        let output = compiled.open + input + compiled.close;
        env.metrics?.recordApply?.(level, Buffer.byteLength(output));
        const after = env.hooks?.emitSync?.('afterStyle', output, { level, pipeline: node.pipeline, builder: applier }) || [];
        for (const candidate of after) if (typeof candidate === 'string') output = candidate;
        return output;
      } catch (error) {
        env.metrics?.recordError?.(error?.code || 'style_apply');
        env.hooks?.emitSync?.('onError', error, { where: 'style.apply', pipeline: node.pipeline });
        if (env.errorPolicy === 'return-input') return String(value ?? '');
        throw error;
      } finally {
        env.metrics?.observe?.('style_apply_duration_ms', performance.now() - started);
      }
    };
    node.fn = applier;

    const getNamedChild = (key, factory) => {
      if (node.namedChildren.has(key)) return node.namedChildren.get(key).fn;
      const child = makeNode([...node.pipeline, factory()]);
      node.namedChildren.set(key, child);
      return child.fn;
    };
    const getDynamicChild = (kind, input) => {
      const color = parseColor(input);
      const key = `${kind}:${colorKey(color)}`;
      if (node.dynamicChildren.has(key)) return node.dynamicChildren.get(key).fn;
      const child = makeNode([...node.pipeline, kind === 'fg' ? fgOp(color) : bgOp(color)]);
      boundedSet(node.dynamicChildren, key, child, dynamicLimit);
      return child.fn;
    };

    const descriptors = {};
    for (const name of Object.keys(EFFECTS)) {
      descriptors[name] = { enumerable: true, configurable: false, get: () => getNamedChild(`effect:${name}`, () => effectOp(name)) };
    }
    for (const [property, name] of Object.entries(NAMED_COLORS)) {
      descriptors[property] = { enumerable: true, configurable: false, get: () => getNamedChild(`fg:${name}`, () => fgOp(namedColor(name))) };
    }
    for (const [property, name] of Object.entries(BACKGROUND_ALIASES)) {
      descriptors[property] = { enumerable: true, configurable: false, get: () => getNamedChild(`bg:${name}`, () => bgOp(namedColor(name))) };
    }

    Object.assign(descriptors, {
      fg: { enumerable: true, configurable: false, value: (color) => getDynamicChild('fg', color) },
      bg: { enumerable: true, configurable: false, value: (color) => getDynamicChild('bg', color) },
      apply: { enumerable: true, configurable: false, value: (input, options) => applier(input, options) },
      compile: {
        enumerable: true, configurable: false,
        value: (styleOrOptions = {}, maybeOptions = {}) => {
          if (node.pipeline.length === 0 && typeof env.compileRootStyle === 'function' &&
              (typeof styleOrOptions === 'function' || typeof styleOrOptions === 'string' || Array.isArray(styleOrOptions))) {
            return env.compileRootStyle(styleOrOptions, maybeOptions);
          }
          const options = styleOrOptions && typeof styleOrOptions === 'object' ? styleOrOptions : {};
          const level = env.getLevel(options.level ?? options.forceLevel);
          let compiled = node.compiled[level];
          if (!compiled) node.compiled[level] = compiled = compilePipeline(node.pipeline, level, env, { optimize: env.optimizePipelines === true });
          return Object.freeze({
            level, pipeline: node.pipeline, open: compiled.open, close: compiled.close,
            apply(input, applyOptions = {}) {
              const text = applyOptions.sanitize === false ? String(input ?? '') : env.sanitize(input);
              return level === 0 ? text : compiled.open + text + compiled.close;
            },
          });
        },
      },
      format: {
        enumerable: true, configurable: false,
        value: (() => {
          const formatBuilder = (format, ...args) => {
            const rendered = env.format(String(format), ...args);
            return node.pipeline.length === 0 ? rendered : applier(rendered);
          };
          Object.defineProperties(formatBuilder, {
            with: {
              enumerable: true,
              value: (formatOptions, format, ...args) => {
                const options = formatOptions && typeof formatOptions === 'object' ? formatOptions : {};
                const rendered = typeof env.formatWith === 'function'
                  ? env.formatWith(options, String(format), ...args)
                  : env.format(String(format), ...args);
                return node.pipeline.length === 0
                  ? rendered
                  : applier(rendered, { forceLevel: options.forceLevel ?? options.level });
              },
            },
            parse: {
              enumerable: true,
              value: (format, formatOptions = {}) => typeof env.parseFormat === 'function'
                ? env.parseFormat(String(format), formatOptions)
                : String(format),
            },
          });
          return formatBuilder;
        })(),
      },
      __rnc: { enumerable: false, configurable: false, writable: false, value: Object.freeze({ id: node.id, pipeline: node.pipeline }) },
    });
    Object.defineProperties(applier, descriptors);
    return node;
  }

  return makeNode([]).fn;
}

export {
  EFFECTS, NAMED_COLORS, BACKGROUND_ALIASES, effectOp, fgOp, bgOp,
  normalizePipeline, compilePipeline, applyPipeline, createStyleRoot,
};
export default { createStyleRoot, compilePipeline, applyPipeline, normalizePipeline };
