'use strict';

import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const VIEW_STUDIO_VERSION = '1.0.1';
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
) {
  if (
    value === null
    || typeof value !== 'object'
  ) {
    return value;
  }

  if (seen.has(value)) {
    throw new TypeError(
      'Circular values are not supported.',
    );
  }

  if (Buffer.isBuffer(value)) {
    return Buffer.from(value);
  }

  if (value instanceof Date) {
    return new Date(value.getTime());
  }

  if (Array.isArray(value)) {
    const output = [];

    seen.set(value, output);

    for (const entry of value) {
      output.push(
        cloneSafe(entry, seen),
      );
    }

    return output;
  }

  if (!isPlainObject(value)) {
    if (
      typeof value.toJSON
      === 'function'
    ) {
      return cloneSafe(
        value.toJSON(),
        seen,
      );
    }

    return String(value);
  }

  const output =
    Object.create(null);

  seen.set(value, output);

  for (
    const [key, child]
    of Object.entries(value)
  ) {
    if (UNSAFE_KEYS.has(key)) {
      continue;
    }

    output[key] =
      cloneSafe(child, seen);
  }

  return output;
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
    throw new TypeError(
      'Circular values are not supported.',
    );
  }

  seen.add(value);

  for (
    const [key, child]
    of Object.entries(value)
  ) {
    if (UNSAFE_KEYS.has(key)) {
      throw new TypeError(
        `Unsafe key [${key}] is not allowed.`,
      );
    }

    deepFreeze(child, seen);
  }

  return Object.freeze(value);
}

function stableValue(
  value,
  seen = new WeakSet(),
) {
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
    value === null
    || typeof value !== 'object'
  ) {
    return value;
  }

  if (seen.has(value)) {
    throw new TypeError(
      'Circular values cannot be serialized.',
    );
  }

  seen.add(value);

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

  if (Array.isArray(value)) {
    return value.map(
      (entry) => (
        stableValue(entry, seen)
      ),
    );
  }

  const output =
    Object.create(null);

  for (
    const key
    of Object.keys(value).sort()
  ) {
    if (!UNSAFE_KEYS.has(key)) {
      output[key] =
        stableValue(
          value[key],
          seen,
        );
    }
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

export function redact(
  value,
  sensitivePaths = [],
  replacement = '[REDACTED]',
) {
  const paths =
    new Set(
      sensitivePaths.map(String),
    );

  const output =
    cloneSafe(value);

  function visit(
    node,
    prefix = '',
  ) {
    if (
      node === null
      || typeof node !== 'object'
    ) {
      return;
    }

    for (const key of Object.keys(node)) {
      const current =
        prefix
          ? `${prefix}.${key}`
          : key;

      if (
        paths.has(current)
        || /(?:secret|token|password|credential|private[_-]?key|api[_-]?key|hmac|authorization|cookie|session)/i
          .test(key)
      ) {
        node[key] = replacement;
      } else {
        visit(
          node[key],
          current,
        );
      }
    }
  }

  visit(output);

  return output;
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
