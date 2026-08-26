'use strict';

import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const VIEW_STUDIO_VERSION = '1.0.2';
export const UNSAFE_KEYS = new Set([
  '__proto__',
  'prototype',
  'constructor',
]);

export function isPlainObject(value) {
  if (
    value === null
    || typeof value !== 'object'
    || Array.isArray(value)
  ) {
    return false;
  }

  const prototype = Object.getPrototypeOf(value);

  return (
    prototype === Object.prototype
    || prototype === null
  );
}

export function assertRecord(
  value,
  label = 'Value',
) {
  if (!isPlainObject(value)) {
    throw new TypeError(
      `${label} must be a plain object.`,
    );
  }

  for (const key of Object.keys(value)) {
    if (UNSAFE_KEYS.has(key)) {
      throw new TypeError(
        `${label} contains unsafe key [${key}].`,
      );
    }
  }

  return value;
}

export function normalizeIdentifier(
  value,
  label = 'Identifier',
) {
  const normalized = String(value || '')
    .trim()
    .toLowerCase();

  if (
    !/^[a-z][a-z0-9]*(?:[.:-][a-z0-9]+)*$/
      .test(normalized)
  ) {
    throw new TypeError(
      `${label} [${normalized}] is invalid.`,
    );
  }

  return normalized;
}

export function normalizeViewName(
  value,
  label = 'View name',
) {
  const normalized = String(value || '')
    .trim()
    .replaceAll('\\', '/')
    .replace(/^\/+|\/+$/g, '');

  if (
    !normalized
    || normalized.includes('..')
    || /[\0\r\n]/.test(normalized)
  ) {
    throw new TypeError(
      `${label} [${normalized}] is invalid.`,
    );
  }

  return normalized;
}

export function cloneSafe(
  value,
  seen = new WeakMap(),
  active = new WeakSet(),
) {
  if (
    value === null
    || typeof value !== 'object'
  ) {
    return value;
  }

  if (active.has(value)) {
    throw new TypeError(
      'Circular values are not supported.',
    );
  }

  if (seen.has(value)) {
    return seen.get(value);
  }

  if (Buffer.isBuffer(value)) {
    const output =
      Buffer.from(value);

    seen.set(value, output);

    return output;
  }

  if (value instanceof Date) {
    const output =
      new Date(value.getTime());

    seen.set(value, output);

    return output;
  }

  active.add(value);

  try {
    if (Array.isArray(value)) {
      const output = [];

      seen.set(value, output);

      for (const entry of value) {
        output.push(
          cloneSafe(
            entry,
            seen,
            active,
          ),
        );
      }

      return output;
    }

    if (!isPlainObject(value)) {
      if (
        typeof value.toJSON
        === 'function'
      ) {
        const json =
          value.toJSON();

        if (json === value) {
          throw new TypeError(
            'Circular values are not supported.',
          );
        }

        const output =
          cloneSafe(
            json,
            seen,
            active,
          );

        seen.set(value, output);

        return output;
      }

      const output =
        String(value);

      seen.set(value, output);

      return output;
    }

    const output =
      Object.create(null);

    seen.set(value, output);

    for (
      const [key, descriptor]
      of Object.entries(
        Object.getOwnPropertyDescriptors(
          value,
        ),
      )
    ) {
      if (
        UNSAFE_KEYS.has(key)
        || descriptor.enumerable
          !== true
      ) {
        continue;
      }

      output[key] =
        Object.hasOwn(
          descriptor,
          'value',
        )
          ? cloneSafe(
              descriptor.value,
              seen,
              active,
            )
          : '[Accessor]';
    }

    return output;
  } finally {
    active.delete(value);
  }
}

export function deepFreeze(
  value,
  seen = new WeakSet(),
) {
  if (
    value === null
    || typeof value !== 'object'
  ) {
    return value;
  }

  if (seen.has(value)) {
    return value;
  }

  seen.add(value);

  for (
    const [key, descriptor]
    of Object.entries(
      Object.getOwnPropertyDescriptors(
        value,
      ),
    )
  ) {
    if (UNSAFE_KEYS.has(key)) {
      throw new TypeError(
        `Unsafe key [${key}] is not allowed.`,
      );
    }

    if (
      Object.hasOwn(
        descriptor,
        'value',
      )
    ) {
      deepFreeze(
        descriptor.value,
        seen,
      );
    }
  }

  return Object.freeze(value);
}

function stableValue(
  value,
  state = null,
  path = '$',
) {
  const context =
    state || {
      seen:
        new WeakMap(),
    };

  if (value === undefined) {
    return {
      $undefined: true,
    };
  }

  if (typeof value === 'bigint') {
    return {
      $bigint: String(value),
    };
  }

  if (typeof value === 'function') {
    return {
      $function:
        value.name || 'anonymous',
    };
  }

  if (typeof value === 'symbol') {
    return {
      $symbol:
        String(value.description || ''),
    };
  }

  if (
    typeof value === 'number'
    && !Number.isFinite(value)
  ) {
    return {
      $number:
        String(value),
    };
  }

  if (
    value === null
    || typeof value !== 'object'
  ) {
    return value;
  }

  if (context.seen.has(value)) {
    return {
      $ref:
        context.seen.get(value),
    };
  }

  context.seen.set(
    value,
    path,
  );

  if (Buffer.isBuffer(value)) {
    return {
      $buffer:
        value.toString('base64'),
    };
  }

  if (value instanceof Date) {
    return {
      $date:
        value.toISOString(),
    };
  }

  if (value instanceof URL) {
    return {
      $url:
        value.href,
    };
  }

  if (value instanceof RegExp) {
    return {
      $regexp:
        value.toString(),
    };
  }

  if (value instanceof Map) {
    return {
      $map:
        [...value.entries()]
          .map(
            ([key, child], index) => [
              stableValue(
                key,
                context,
                `${path}.$map[${index}].key`,
              ),
              stableValue(
                child,
                context,
                `${path}.$map[${index}].value`,
              ),
            ],
          ),
    };
  }

  if (value instanceof Set) {
    return {
      $set:
        [...value.values()]
          .map(
            (child, index) => (
              stableValue(
                child,
                context,
                `${path}.$set[${index}]`,
              )
            ),
          ),
    };
  }

  if (Array.isArray(value)) {
    return value.map(
      (entry, index) => (
        stableValue(
          entry,
          context,
          `${path}[${index}]`,
        )
      ),
    );
  }

  const output =
    Object.create(null);

  const descriptors =
    Object.getOwnPropertyDescriptors(
      value,
    );

  if (!isPlainObject(value)) {
    output.$type =
      value.constructor?.name
      || 'Object';
  }

  for (
    const key
    of Object.keys(descriptors).sort()
  ) {
    const descriptor =
      descriptors[key];

    if (
      UNSAFE_KEYS.has(key)
      || descriptor.enumerable
        !== true
    ) {
      continue;
    }

    output[key] =
      Object.hasOwn(
        descriptor,
        'value',
      )
        ? stableValue(
            descriptor.value,
            context,
            `${path}.${key}`,
          )
        : {
            $accessor: true,
          };
  }

  return output;
}

export function stableStringify(
  value,
  space = 0,
) {
  return JSON.stringify(
    stableValue(value),
    null,
    space,
  );
}

export function sha256(value) {
  const bytes =
    Buffer.isBuffer(value)
      ? value
      : Buffer.from(String(value));

  return crypto
    .createHash('sha256')
    .update(bytes)
    .digest('hex');
}

export function hmacSha256(
  key,
  value,
) {
  const secret =
    Buffer.isBuffer(key)
      ? key
      : Buffer.from(String(key));

  const bytes =
    Buffer.isBuffer(value)
      ? value
      : Buffer.from(String(value));

  return crypto
    .createHmac(
      'sha256',
      secret,
    )
    .update(bytes)
    .digest('hex');
}

export function safeEqualHex(
  left,
  right,
) {
  if (
    !/^[a-f0-9]+$/i.test(String(left))
    || !/^[a-f0-9]+$/i.test(String(right))
  ) {
    return false;
  }

  const a =
    Buffer.from(String(left), 'hex');

  const b =
    Buffer.from(String(right), 'hex');

  return (
    a.length === b.length
    && crypto.timingSafeEqual(a, b)
  );
}

export function parseBoolean(
  value,
  fallback = false,
) {
  if (typeof value === 'boolean') {
    return value;
  }

  if (
    value === null
    || value === undefined
    || value === ''
  ) {
    return fallback;
  }

  const normalized =
    String(value)
      .trim()
      .toLowerCase();

  if (
    [
      '1',
      'true',
      'yes',
      'on',
      'enabled',
    ].includes(normalized)
  ) {
    return true;
  }

  if (
    [
      '0',
      'false',
      'no',
      'off',
      'disabled',
    ].includes(normalized)
  ) {
    return false;
  }

  return fallback;
}

export function parseInteger(
  value,
  fallback = 0,
  {
    min = -Infinity,
    max = Infinity,
  } = {},
) {
  if (
    typeof value === 'number'
    && Number.isSafeInteger(value)
  ) {
    return Math.min(
      max,
      Math.max(min, value),
    );
  }

  const input =
    String(value ?? '').trim();

  if (!/^[+-]?\d+$/.test(input)) {
    return fallback;
  }

  const parsed = Number(input);

  if (!Number.isSafeInteger(parsed)) {
    return fallback;
  }

  return Math.min(
    max,
    Math.max(min, parsed),
  );
}

export function parseDuration(
  value,
  fallback = null,
) {
  if (
    value === null
    || value === undefined
    || value === ''
  ) {
    return fallback;
  }

  if (
    typeof value === 'number'
    && Number.isFinite(value)
  ) {
    return Math.max(0, value);
  }

  const match =
    /^(\d+(?:\.\d+)?)\s*(ms|s|m|h|d)?$/i
      .exec(String(value).trim());

  if (!match) {
    return fallback;
  }

  const factors = {
    ms: 1,
    s: 1_000,
    m: 60_000,
    h: 3_600_000,
    d: 86_400_000,
  };

  return Math.round(
    Number(match[1])
    * factors[
      (match[2] || 'ms')
        .toLowerCase()
    ],
  );
}

export function parseJson(
  value,
  fallback = null,
) {
  if (
    value === null
    || value === undefined
    || value === ''
  ) {
    return fallback;
  }

  if (
    isPlainObject(value)
    || Array.isArray(value)
  ) {
    return cloneSafe(value);
  }

  return JSON.parse(
    String(value),
  );
}

const SENSITIVE_DIAGNOSTIC_KEY =
  /(?:secret|token|password|credential|private[_-]?key|api[_-]?key|hmac|authorization|cookie|session|pepper|signature|access[_-]?key|refresh[_-]?token)/i;

function boundedDiagnosticString(
  value,
  maxBytes,
) {
  const source =
    String(value);

  if (
    Buffer.byteLength(
      source,
      'utf8',
    ) <= maxBytes
  ) {
    return source;
  }

  let output = '';
  let bytes = 0;

  for (const character of source) {
    const width =
      Buffer.byteLength(
        character,
        'utf8',
      );

    if (
      bytes + width
      > maxBytes
    ) {
      break;
    }

    output += character;
    bytes += width;
  }

  return `${output}…[truncated]`;
}

function diagnosticPath(
  parent,
  key,
) {
  return /^[A-Za-z_$][A-Za-z0-9_$]*$/
    .test(String(key))
      ? `${parent}.${key}`
      : `${parent}[${JSON.stringify(String(key))}]`;
}

function normalizedSensitivePaths(
  values,
) {
  const output =
    new Set();

  for (const value of values || []) {
    const path =
      String(value || '').trim();

    if (!path) {
      continue;
    }

    output.add(path);
    output.add(
      path.startsWith('$.')
        ? path
        : `$.${path}`,
    );
  }

  return output;
}

/**
 * Convert arbitrary framework/runtime values into a bounded, JSON-safe,
 * redacted diagnostic projection. Shared references and real cycles are
 * represented explicitly instead of failing the command that is trying to
 * diagnose them. Getters are never invoked.
 */
export function diagnosticValue(
  value,
  options = {},
) {
  const settings = {
    maxDepth:
      Math.max(
        1,
        Number(options.maxDepth)
          || 12,
      ),

    maxEntries:
      Math.max(
        1,
        Number(options.maxEntries)
          || 256,
      ),

    maxArrayItems:
      Math.max(
        1,
        Number(options.maxArrayItems)
          || 256,
      ),

    maxStringBytes:
      Math.max(
        16,
        Number(options.maxStringBytes)
          || 16_384,
      ),

    maxNodes:
      Math.max(
        1,
        Number(options.maxNodes)
          || 10_000,
      ),

    includeStack:
      options.includeStack === true,

    replacement:
      String(
        options.replacement
        || '[REDACTED]',
      ),

    sensitivePaths:
      normalizedSensitivePaths(
        options.sensitivePaths,
      ),
  };

  const state = {
    seen:
      new WeakMap(),
    active:
      new WeakSet(),
    nodes: 0,
  };

  function project(
    input,
    path = '$',
    depth = 0,
  ) {
    if (
      input === null
      || typeof input === 'boolean'
      || typeof input === 'string'
    ) {
      return typeof input === 'string'
        ? boundedDiagnosticString(
            input,
            settings.maxStringBytes,
          )
        : input;
    }

    if (input === undefined) {
      return '[Undefined]';
    }

    if (typeof input === 'number') {
      return Number.isFinite(input)
        ? input
        : `[Number:${String(input)}]`;
    }

    if (typeof input === 'bigint') {
      return `[BigInt:${String(input)}]`;
    }

    if (typeof input === 'symbol') {
      return `[Symbol:${String(input.description || '')}]`;
    }

    if (typeof input === 'function') {
      return `[Function:${input.name || 'anonymous'}]`;
    }

    if (typeof input !== 'object') {
      return boundedDiagnosticString(
        String(input),
        settings.maxStringBytes,
      );
    }

    const firstPath =
      state.seen.get(input);

    if (firstPath) {
      return state.active.has(input)
        ? `[Circular:${firstPath}]`
        : `[Reference:${firstPath}]`;
    }

    if (depth >= settings.maxDepth) {
      return `[MaxDepth:${settings.maxDepth}]`;
    }

    state.nodes += 1;

    if (state.nodes > settings.maxNodes) {
      return `[MaxNodes:${settings.maxNodes}]`;
    }

    state.seen.set(
      input,
      path,
    );

    state.active.add(input);

    try {
      if (Buffer.isBuffer(input)) {
        return {
          type: 'Buffer',
          bytes:
            input.byteLength,
        };
      }

      if (
        ArrayBuffer.isView(input)
        && !Buffer.isBuffer(input)
      ) {
        return {
          type:
            input.constructor?.name
            || 'TypedArray',
          bytes:
            input.byteLength,
          length:
            Number(input.length)
            || null,
        };
      }

      if (input instanceof ArrayBuffer) {
        return {
          type: 'ArrayBuffer',
          bytes:
            input.byteLength,
        };
      }

      if (input instanceof Date) {
        return Number.isNaN(
          input.getTime(),
        )
          ? '[InvalidDate]'
          : input.toISOString();
      }

      if (input instanceof URL) {
        return input.href;
      }

      if (input instanceof RegExp) {
        return input.toString();
      }

      if (input instanceof Error) {
        const output = {
          name:
            input.name
            || 'Error',
          code:
            input.code
            ?? null,
          message:
            boundedDiagnosticString(
              input.message
              || String(input),
              settings.maxStringBytes,
            ),
        };

        if (
          settings.includeStack
          && input.stack
        ) {
          output.stack =
            boundedDiagnosticString(
              input.stack,
              settings.maxStringBytes,
            );
        }

        if (input.cause !== undefined) {
          output.cause =
            project(
              input.cause,
              `${path}.cause`,
              depth + 1,
            );
        }

        if (input.details !== undefined) {
          output.details =
            project(
              input.details,
              `${path}.details`,
              depth + 1,
            );
        }

        return output;
      }

      if (input instanceof Promise) {
        return '[Promise]';
      }

      if (input instanceof WeakMap) {
        return '[WeakMap]';
      }

      if (input instanceof WeakSet) {
        return '[WeakSet]';
      }

      if (input instanceof Map) {
        const output = [];
        let index = 0;

        for (
          const [key, child]
          of input.entries()
        ) {
          if (index >= settings.maxEntries) {
            output.push({
              truncated:
                input.size - index,
            });
            break;
          }

          output.push({
            key:
              project(
                key,
                `${path}.entries[${index}].key`,
                depth + 1,
              ),
            value:
              project(
                child,
                `${path}.entries[${index}].value`,
                depth + 1,
              ),
          });

          index += 1;
        }

        return {
          type: 'Map',
          size:
            input.size,
          entries:
            output,
        };
      }

      if (input instanceof Set) {
        const values = [];
        let index = 0;

        for (const child of input.values()) {
          if (index >= settings.maxEntries) {
            values.push(
              `[Truncated:${input.size - index}]`,
            );
            break;
          }

          values.push(
            project(
              child,
              `${path}.values[${index}]`,
              depth + 1,
            ),
          );

          index += 1;
        }

        return {
          type: 'Set',
          size:
            input.size,
          values,
        };
      }

      if (Array.isArray(input)) {
        const limit =
          Math.min(
            input.length,
            settings.maxArrayItems,
          );

        const output = [];

        for (
          let index = 0;
          index < limit;
          index += 1
        ) {
          output.push(
            project(
              input[index],
              `${path}[${index}]`,
              depth + 1,
            ),
          );
        }

        if (input.length > limit) {
          output.push(
            `[Truncated:${input.length - limit}]`,
          );
        }

        return output;
      }

      const output = {};

      if (!isPlainObject(input)) {
        output.$type =
          input.constructor?.name
          || 'Object';
      }

      let count = 0;

      const descriptors =
        Object.getOwnPropertyDescriptors(
          input,
        );

      for (
        const key
        of Object.keys(descriptors).sort()
      ) {
        const descriptor =
          descriptors[key];

        if (
          descriptor.enumerable
            !== true
          || UNSAFE_KEYS.has(key)
        ) {
          continue;
        }

        if (count >= settings.maxEntries) {
          output.$truncated =
            Math.max(
              0,
              Object.keys(descriptors).length
              - count,
            );
          break;
        }

        const currentPath =
          diagnosticPath(
            path,
            key,
          );

        if (
          settings.sensitivePaths
            .has(currentPath)
          || settings.sensitivePaths
            .has(
              currentPath.replace(/^\$\./, ''),
            )
          || SENSITIVE_DIAGNOSTIC_KEY
            .test(key)
        ) {
          output[key] =
            settings.replacement;
        } else if (
          Object.hasOwn(
            descriptor,
            'value',
          )
        ) {
          output[key] =
            project(
              descriptor.value,
              currentPath,
              depth + 1,
            );
        } else {
          output[key] =
            '[Accessor]';
        }

        count += 1;
      }

      return output;
    } catch (error) {
      return {
        $diagnosticError:
          boundedDiagnosticString(
            error?.message
            || String(error),
            settings.maxStringBytes,
          ),
        $type:
          input.constructor?.name
          || 'Object',
      };
    } finally {
      state.active.delete(input);
    }
  }

  return project(value);
}

export function errorSnapshot(
  error,
  options = {},
) {
  return diagnosticValue(
    error,
    {
      includeStack:
        options.includeStack === true,
      maxDepth:
        options.maxDepth || 8,
      maxEntries:
        options.maxEntries || 128,
      maxStringBytes:
        options.maxStringBytes
        || 16_384,
      sensitivePaths:
        options.sensitivePaths,
      replacement:
        options.replacement,
    },
  );
}

export function redact(
  value,
  sensitivePaths = [],
  replacement = '[REDACTED]',
  options = {},
) {
  return diagnosticValue(
    value,
    {
      ...options,
      sensitivePaths,
      replacement,
    },
  );
}

function readApplicationPath(
  app,
  key,
) {
  if (!app) {
    return null;
  }

  let value;

  try {
    value = app[key];
  } catch {
    return null;
  }

  if (typeof value === 'function') {
    try {
      value = value.call(app);
    } catch {
      return null;
    }
  }

  return (
    typeof value === 'string'
    && value.trim()
  )
    ? value
    : null;
}

export function rootOf(
  app = null,
  fallback = process.cwd(),
) {
  for (
    const candidate
    of [
      readApplicationPath(
        app,
        'basePath',
      ),

      readApplicationPath(
        app,
        'rootPath',
      ),

      readApplicationPath(
        app,
        'path',
      ),

      readApplicationPath(
        app,
        'root',
      ),

      fallback,
    ]
  ) {
    if (
      typeof candidate === 'string'
      && candidate.trim()
    ) {
      return path.resolve(candidate);
    }
  }

  return path.resolve(fallback);
}

export function resolveInside(
  root,
  candidate,
  label = 'Path',
) {
  const absoluteRoot =
    path.resolve(root);

  const absolute =
    path.resolve(
      absoluteRoot,
      candidate,
    );

  const relative =
    path.relative(
      absoluteRoot,
      absolute,
    );

  if (
    relative.startsWith('..')
    || path.isAbsolute(relative)
  ) {
    throw new Error(
      `${label} escapes the application root.`,
    );
  }

  return absolute;
}

export async function assertNoSymlinkEscape(
  root,
  target,
) {
  const absoluteRoot =
    path.resolve(root);

  const absoluteTarget =
    path.resolve(target);

  const relative =
    path.relative(
      absoluteRoot,
      absoluteTarget,
    );

  if (
    relative.startsWith('..')
    || path.isAbsolute(relative)
  ) {
    throw new Error(
      'Target escapes the application root.',
    );
  }

  let current =
    absoluteRoot;

  for (
    const segment
    of relative
      .split(path.sep)
      .filter(Boolean)
  ) {
    current =
      path.join(
        current,
        segment,
      );

    try {
      const stat =
        await fs.lstat(current);

      if (stat.isSymbolicLink()) {
        throw new Error(
          `Symlinked View Studio target is not allowed: ${current}.`,
        );
      }
    } catch (error) {
      if (error?.code === 'ENOENT') {
        return;
      }

      throw error;
    }
  }
}

export async function writeAtomic(
  file,
  value,
  options = {},
) {
  const target =
    path.resolve(file);

  await fs.mkdir(
    path.dirname(target),
    {
      recursive: true,
      mode: 0o700,
    },
  );

  const temporary =
    `${target}.${process.pid}.`
    + `${crypto.randomBytes(6).toString('hex')}.tmp`;

  const bytes =
    typeof value === 'string'
    || Buffer.isBuffer(value)
      ? value
      : `${JSON.stringify(value, null, 2)}\n`;

  const handle =
    await fs.open(
      temporary,
      'wx',
      options.mode || 0o600,
    );

  try {
    await handle.writeFile(bytes);

    if (options.fsync !== false) {
      await handle.sync();
    }
  } finally {
    await handle.close();
  }

  await fs.rename(
    temporary,
    target,
  );

  await fs.chmod(
    target,
    options.mode || 0o600,
  );

  return target;
}

export async function readJson(
  file,
  fallback = null,
) {
  try {
    return JSON.parse(
      await fs.readFile(
        file,
        'utf8',
      ),
    );
  } catch (error) {
    if (error?.code === 'ENOENT') {
      return fallback;
    }

    throw error;
  }
}

export async function walkFiles(
  root,
  options = {},
) {
  const output = [];

  const extensions =
    new Set(
      options.extensions || [],
    );

  const maxFiles =
    Math.max(
      1,
      Number(options.maxFiles)
        || 100_000,
    );

  async function visit(directory) {
    const entries =
      await fs.readdir(
        directory,
        {
          withFileTypes: true,
        },
      );

    for (const entry of entries) {
      if (output.length >= maxFiles) {
        throw new RangeError(
          `File scan exceeds ${maxFiles} entries.`,
        );
      }

      const absolute =
        path.join(
          directory,
          entry.name,
        );

      if (entry.isDirectory()) {
        await visit(absolute);
      } else if (
        entry.isFile()
        && (
          !extensions.size
          || extensions.has(
            path.extname(entry.name),
          )
        )
      ) {
        output.push(absolute);
      }
    }
  }

  try {
    await visit(root);
  } catch (error) {
    if (error?.code !== 'ENOENT') {
      throw error;
    }
  }

  return output.sort();
}

export async function importFresh(file) {
  const stat =
    await fs.stat(file);

  const url =
    pathToFileURL(file);

  url.searchParams.set(
    'v',
    `${stat.mtimeMs}-${stat.size}`,
  );

  return import(url.href);
}

export function resolveService(
  app,
  name,
  fallback = null,
) {
  for (
    const target
    of [
      app,
      app?.container,
    ].filter(Boolean)
  ) {
    for (
      const method
      of [
        'resolve',
        'make',
        'get',
      ]
    ) {
      try {
        if (
          typeof target?.[method]
          === 'function'
        ) {
          const value =
            target[method](name);

          if (
            value !== undefined
            && value !== null
          ) {
            return value;
          }
        }
      } catch {}
    }
  }

  return fallback;
}

function bindingExists(
  target,
  name,
) {
  for (
    const method
    of [
      'has',
      'bound',
    ]
  ) {
    try {
      if (
        typeof target?.[method]
        === 'function'
        && target[method](name)
      ) {
        return true;
      }
    } catch {}
  }

  for (
    const mapName
    of [
      'services',
      'bindings',
      'instances',
    ]
  ) {
    try {
      if (
        target?.[mapName]
          instanceof Map
        && target[mapName].has(name)
      ) {
        return true;
      }
    } catch {}
  }

  return false;
}

export function bindService(
  app,
  name,
  value,
  options = {},
) {
  const target =
    app?.container || app;

  if (!target || !name) {
    return false;
  }

  if (bindingExists(target, name)) {
    return true;
  }

  for (
    const attempt
    of [
      () => (
        typeof target.instance
        === 'function'
          ? target.instance(
              name,
              value,
            )
          : false
      ),

      () => (
        options.singleton !== false
        && typeof target.singleton
          === 'function'
          ? target.singleton(
              name,
              () => value,
            )
          : false
      ),

      () => (
        typeof target.bind
        === 'function'
          ? target.bind(
              name,
              () => value,
            )
          : false
      ),

      () => (
        typeof target.set
        === 'function'
          ? target.set(
              name,
              value,
            )
          : false
      ),
    ]
  ) {
    try {
      const result = attempt();

      if (bindingExists(target, name)) {
        return true;
      }

      if (
        result !== false
        && result !== undefined
      ) {
        return true;
      }
    } catch {}
  }

  return false;
}

function tagApplied(
  app,
  binding,
  tag,
) {
  for (
    const target
    of [
      app,
      app?.container,
    ].filter(Boolean)
  ) {
    try {
      const values =
        target.keysTagged?.(tag);

      if (
        Array.isArray(values)
        && values.includes(binding)
      ) {
        return true;
      }
    } catch {}
  }

  return false;
}

export function tagService(
  app,
  binding,
  ...tags
) {
  const names =
    (
      Array.isArray(binding)
        ? binding
        : [binding]
    )
      .flat()
      .map(String)
      .filter(Boolean);

  const normalizedTags =
    tags
      .flat()
      .map(String)
      .filter(Boolean);

  const inspectable =
    [
      app,
      app?.container,
    ]
      .some(
        (target) => (
          typeof target?.keysTagged
          === 'function'
        ),
      );

  for (
    const target
    of [
      app,
      app?.container,
    ].filter(Boolean)
  ) {
    if (
      typeof target.tag
      !== 'function'
    ) {
      continue;
    }

    try {
      for (const name of names) {
        target.tag(
          name,
          ...normalizedTags,
        );
      }

      if (
        !inspectable
        || names.every(
          (name) => (
            normalizedTags.every(
              (tag) => (
                tagApplied(
                  app,
                  name,
                  tag,
                )
              ),
            )
          ),
        )
      ) {
        return true;
      }
    } catch {}
  }

  return false;
}

export function taggedBindings(
  app,
  tag,
) {
  const values = [];

  for (
    const target
    of [
      app,
      app?.container,
    ].filter(Boolean)
  ) {
    try {
      const found =
        target.keysTagged?.(tag);

      if (Array.isArray(found)) {
        values.push(...found);
      }
    } catch {}
  }

  return [...new Set(values)];
}

export async function callFirst(
  targets,
  methods,
  ...args
) {
  for (
    const target
    of targets.filter(Boolean)
  ) {
    for (const method of methods) {
      if (
        typeof target?.[method]
        !== 'function'
      ) {
        continue;
      }

      try {
        return await target[method](
          ...args,
        );
      } catch (error) {
        if (
          error?.code
          === 'ERR_METHOD_NOT_IMPLEMENTED'
        ) {
          continue;
        }

        throw error;
      }
    }
  }

  return undefined;
}

export function commandArgument(
  input,
  name,
  fallback = undefined,
) {
  try {
    if (
      typeof input?.argument
      === 'function'
    ) {
      const value =
        input.argument(name);

      if (value !== undefined) {
        return value;
      }
    }
  } catch {}

  return (
    input?.arguments?.[name]
    ?? input?.args?.[name]
    ?? input?.[name]
    ?? fallback
  );
}

export function commandOption(
  input,
  name,
  fallback = undefined,
) {
  try {
    if (
      typeof input?.option
      === 'function'
    ) {
      const value =
        input.option(name);

      if (value !== undefined) {
        return value;
      }
    }
  } catch {}

  return (
    input?.options?.[name]
    ?? input?.[name]
    ?? fallback
  );
}

export function toArray(value) {
  if (
    value === null
    || value === undefined
    || value === ''
  ) {
    return [];
  }

  return (
    Array.isArray(value)
      ? value
      : String(value).split(',')
  )
    .map(
      (entry) => (
        String(entry).trim()
      ),
    )
    .filter(Boolean);
}

export function viewNameFromFile(
  root,
  file,
) {
  const relative =
    path.relative(root, file)
      .split(path.sep)
      .join('/');

  return relative
    .replace(
      /\.(?:rnv|md|markdown|html)$/i,
      '',
    )
    .split('/')
    .join('.');
}

export function sourceFormat(file) {
  const extension =
    path.extname(file)
      .toLowerCase();

  if (
    extension === '.md'
    || extension === '.markdown'
  ) {
    return 'markdown';
  }

  if (extension === '.html') {
    return 'html';
  }

  return 'rnv';
}
