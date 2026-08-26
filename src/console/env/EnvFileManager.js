'use strict';

// src/console/env/EnvFileManager.js
// Zero-dependency, compatibility-first environment-file operations for RawNode Console.
//
// Design goals:
// - preserve comments, ordering, quoting, line endings, and multiline values
// - detect duplicate/conflicting assignments before the dotenv map collapses them
// - redact secret values by default using RawNode Dotenv's central classification policy
// - confine paths to the application root unless an explicit escape hatch is supplied
// - write atomically, back up existing files, fsync best-effort, and use safe permissions
// - remain usable before the full application has booted

import crypto from 'node:crypto';
import path from 'node:path';
import { constants as fsConstants } from 'node:fs';
import {
  access,
  chmod,
  copyFile,
  lstat,
  mkdir,
  open,
  readFile,
  rename,
  rm,
  stat,
} from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

import {
  Dotenv,
  classifyKey,
  mask,
  maskConfig,
  redactDiagnostic,
  validateEnterprisePolicy,
} from '#dotenv';

const ASSIGNMENT_RE = /^(\s*)(export\s+)?([A-Za-z_][A-Za-z0-9_.-]*)(\s*)=(\s*)(.*)$/;
const PORTABLE_KEY_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;
const REFERENCE_RE = /^\$\{[A-Za-z_][A-Za-z0-9_]*(?:(?::-|:-|\?)[^}]*)?\}$/;
const TRUE = new Set(['1', 'true', 'yes', 'y', 'on', 'enabled']);
const FALSE = new Set(['0', 'false', 'no', 'n', 'off', 'disabled']);
const PLACEHOLDERS = new Set([
  '',
  'change_me',
  'changeme',
  'change-me',
  'default',
  'default_secret',
  'development',
  'dev',
  'example',
  'password',
  'rawnode-dev-secret',
  'rawnode_secret_change_me',
  'secret',
  'super_secret',
  'test',
]);
const CRITICAL_SECRET_RE = /(?:^|_)(?:APP_KEY|JWT_SECRET|SESSION_SECRET|AUTH_SECRET|LIVE_SECRET|HASH_PEPPER|SIGNING_KEY|PRIVATE_KEY|CLIENT_SECRET)(?:$|_)/i;
const DEFAULT_MAX_FILE_BYTES = 16 * 1024 * 1024;
const DEFAULT_BACKUP_DIR = path.join('storage', 'framework', 'env-backups');
const DEFAULT_MODE = 0o600;

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function safeResolve(app, key, fallback = null) {
  try {
    if (app && typeof app.resolve === 'function') {
      const value = app.resolve(key);
      return value === undefined ? fallback : value;
    }
  } catch {}
  return fallback;
}

function appRoot(app) {
  if (typeof app?.rootPath === 'string' && app.rootPath) return path.resolve(app.rootPath);
  if (typeof app?.basePath === 'function') {
    try {
      const value = app.basePath();
      if (value) return path.resolve(String(value));
    } catch {}
  }
  if (typeof app?.basePath === 'string' && app.basePath) return path.resolve(app.basePath);
  return process.cwd();
}

function normalizeMode(value, fallback = DEFAULT_MODE) {
  if (value == null || value === '') return fallback;
  if (Number.isInteger(value)) return Math.max(0, Math.min(0o777, value));
  const source = String(value).trim().toLowerCase();
  const normalized = source.startsWith('0o') ? source.slice(2) : source.replace(/^0+/, '');
  if (!/^[0-7]{3,4}$/.test(normalized)) return fallback;
  const parsed = Number.parseInt(normalized, 8);
  return Number.isInteger(parsed) ? Math.max(0, Math.min(0o777, parsed)) : fallback;
}

function normalizeEnvironment(value) {
  return String(value || process.env.APP_ENV || process.env.NODE_ENV || 'development').trim().toLowerCase() || 'development';
}

function isProductionEnvironment(value) {
  const env = normalizeEnvironment(value);
  return env === 'production' || env === 'prod';
}

function normalizeSeverity(value) {
  const level = String(value || 'warning').toLowerCase();
  if (level === 'warn') return 'warning';
  if (level === 'fatal') return 'error';
  return ['info', 'warning', 'error'].includes(level) ? level : 'warning';
}

function issue(severity, code, message, metadata = {}) {
  return {
    severity: normalizeSeverity(severity),
    code,
    message,
    ...metadata,
  };
}

function timestampForPath(date = new Date()) {
  return date.toISOString().replace(/[:.]/g, '-');
}

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function structuralFingerprint(assignments) {
  const rows = assignments
    .map((entry) => {
      const classification = classifyKey(entry.key);
      return `${entry.key}=${classification === 'secret' ? '[secret]' : entry.value}`;
    })
    .sort();
  return sha256(rows.join('\n'));
}

function redactValueForKey(key, value, options = {}) {
  return classifyKey(key, options) === 'secret' ? mask(value, options) : value;
}

function redactOccurrence(entry, options = {}) {
  return {
    line: entry.line,
    endLine: entry.endLine,
    value: redactValueForKey(entry.key, entry.value, options),
    classification: classifyKey(entry.key, options),
  };
}

function entropyBits(value) {
  const source = String(value || '');
  if (!source) return 0;
  const counts = new Map();
  for (const char of source) counts.set(char, (counts.get(char) || 0) + 1);
  let entropy = 0;
  for (const count of counts.values()) {
    const p = count / source.length;
    entropy -= p * Math.log2(p);
  }
  return entropy * source.length;
}

function isReference(value) {
  return REFERENCE_RE.test(String(value || '').trim());
}

function placeholderForKey(key) {
  const upper = String(key || '').toUpperCase();
  if (upper.includes('PASSWORD') || upper.endsWith('_PASS') || upper.endsWith('_PWD')) return '';
  if (upper.includes('URI') || upper.includes('URL')) return '';
  if (upper.includes('PRIVATE_KEY')) return '-----BEGIN PRIVATE KEY-----\nchange_me\n-----END PRIVATE KEY-----';
  if (upper.includes('KEY') || upper.includes('SECRET') || upper.includes('TOKEN') || upper.includes('PEPPER')) {
    return 'change_me_to_a_long_random_secure_string';
  }
  return 'change_me';
}

function formatEnvValue(originalValue) {
  const value = String(originalValue ?? '');
  let mustQuote = false;
  if (value === '' || value.trim() !== value || /[\s#="']/.test(value) || value.includes('\n') || value.includes('\r')) {
    mustQuote = true;
  }
  if (!mustQuote) return value;
  const escaped = value
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\r')
    .replace(/\t/g, '\\t');
  return `"${escaped}"`;
}

function findClosingQuote(source, quote) {
  let escaping = false;
  for (let index = 1; index < source.length; index++) {
    const char = source[index];
    if (escaping) {
      escaping = false;
      continue;
    }
    if (char === '\\') {
      escaping = true;
      continue;
    }
    if (char === quote) return index;
  }
  return -1;
}

function unescapeQuoted(source, quote) {
  let output = '';
  let escaping = false;
  for (const char of source) {
    if (escaping) {
      if (char === 'n') output += '\n';
      else if (char === 'r') output += '\r';
      else if (char === 't') output += '\t';
      else if (char === '\\') output += '\\';
      else if (char === quote) output += quote;
      else output += char;
      escaping = false;
      continue;
    }
    if (char === '\\') {
      escaping = true;
      continue;
    }
    output += char;
  }
  if (escaping) output += '\\';
  return output;
}

function parseRawValue(rawValue, afterEquals = '') {
  const source = String(rawValue ?? '');
  const first = source[0];

  if (first === '"' || first === "'") {
    const closing = findClosingQuote(source, first);
    if (closing < 0) {
      return {
        value: unescapeQuoted(source.slice(1), first),
        rawValue: source,
        quote: first,
        unclosedQuote: true,
        inlineComment: '',
        unquotedHashValue: false,
      };
    }

    const inner = source.slice(1, closing);
    const trailing = source.slice(closing + 1);
    const inlineComment = /^\s+#/.test(trailing) ? trailing : '';
    return {
      value: unescapeQuoted(inner, first),
      rawValue: source,
      quote: first,
      unclosedQuote: false,
      inlineComment,
      unquotedHashValue: false,
    };
  }

  if (source.startsWith('#')) {
    return {
      value: '',
      rawValue: source,
      quote: null,
      unclosedQuote: false,
      inlineComment: source,
      // A value written immediately after '=' is almost certainly intended as
      // a literal hash-prefixed value. Whitespace before the hash is treated as
      // an intentional comment to avoid unsafe guessing.
      unquotedHashValue: afterEquals.length === 0,
    };
  }

  const commentMatch = source.match(/\s+#/);
  const commentIndex = commentMatch ? commentMatch.index : -1;
  const valuePart = commentIndex >= 0 ? source.slice(0, commentIndex) : source;
  const inlineComment = commentIndex >= 0 ? source.slice(commentIndex) : '';
  return {
    value: valuePart.trim(),
    rawValue: source,
    quote: null,
    unclosedQuote: false,
    inlineComment,
    unquotedHashValue: false,
  };
}

function quoteIsClosed(source, quote) {
  return findClosingQuote(source, quote) >= 0;
}

function relativeDisplay(root, filePath) {
  const relative = path.relative(root, filePath);
  if (!relative || relative === '') return path.basename(filePath);
  if (relative.startsWith('..') || path.isAbsolute(relative)) return filePath;
  return relative.split(path.sep).join('/');
}

function pathIsWithin(root, candidate) {
  const relative = path.relative(root, candidate);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

async function exists(filePath) {
  try {
    await access(filePath, fsConstants.F_OK);
    return true;
  } catch {
    return false;
  }
}

async function bestEffortDirectorySync(directory) {
  let handle;
  try {
    handle = await open(directory, 'r');
    await handle.sync();
  } catch {
    // Directory fsync is not supported uniformly across platforms/filesystems.
  } finally {
    try { await handle?.close(); } catch {}
  }
}

async function assertNotSymlink(filePath, options = {}) {
  if (options.allowSymlink === true) return;
  try {
    const metadata = await lstat(filePath);
    if (metadata.isSymbolicLink()) {
      const error = new Error(`Refusing to mutate symbolic-link environment file: ${filePath}`);
      error.code = 'ENV_SYMLINK_REFUSED';
      throw error;
    }
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
  }
}

async function writeAtomic(filePath, contents, options = {}) {
  const mode = normalizeMode(options.mode, DEFAULT_MODE);
  const dryRun = options.dryRun === true;
  const backup = options.backup !== false;
  const allowSymlink = options.allowSymlink === true;
  const backupDir = options.backupDir;
  const targetExists = await exists(filePath);

  await assertNotSymlink(filePath, { allowSymlink });

  let backupPath = null;
  if (targetExists && backup) {
    const directory = backupDir || path.dirname(filePath);
    if (!dryRun) await mkdir(directory, { recursive: true });
    const suffix = `${timestampForPath()}.${crypto.randomBytes(3).toString('hex')}`;
    backupPath = path.join(directory, `${path.basename(filePath)}.${suffix}.bak`);
  }

  if (dryRun) {
    return {
      written: false,
      dryRun: true,
      target: filePath,
      backup: backupPath,
      bytes: Buffer.byteLength(contents),
      mode: `0${mode.toString(8)}`,
    };
  }

  await mkdir(path.dirname(filePath), { recursive: true });
  if (backupPath) {
    await copyFile(filePath, backupPath, fsConstants.COPYFILE_EXCL);
    await chmod(backupPath, DEFAULT_MODE).catch(() => {});
  }

  const temporaryPath = path.join(
    path.dirname(filePath),
    `.${path.basename(filePath)}.tmp-${process.pid}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
  );

  let handle;
  try {
    handle = await open(temporaryPath, 'wx', mode);
    await handle.writeFile(contents, 'utf8');
    await handle.sync();
    await handle.close();
    handle = null;
    await chmod(temporaryPath, mode).catch(() => {});

    try {
      await rename(temporaryPath, filePath);
    } catch (error) {
      // POSIX rename replaces atomically. Windows may reject replacing an
      // existing target. The backup above preserves recoverability.
      if (!['EEXIST', 'EPERM', 'ENOTEMPTY'].includes(error?.code)) throw error;
      await rm(filePath, { force: true });
      await rename(temporaryPath, filePath);
    }

    await bestEffortDirectorySync(path.dirname(filePath));
  } catch (error) {
    try { await handle?.close(); } catch {}
    try { await rm(temporaryPath, { force: true }); } catch {}
    throw error;
  }

  return {
    written: true,
    dryRun: false,
    target: filePath,
    backup: backupPath,
    bytes: Buffer.byteLength(contents),
    mode: `0${mode.toString(8)}`,
  };
}

async function loadSchemaFile(filePath) {
  if (!filePath) return null;
  const extension = path.extname(filePath).toLowerCase();
  if (extension === '.json') return JSON.parse(await readFile(filePath, 'utf8'));
  const metadata = await stat(filePath);
  const module = await import(`${pathToFileURL(filePath).href}?mtime=${metadata.mtimeMs}`);
  return module.default || module.schema || module;
}

/**
 * Parsed, formatting-preserving environment document.
 */
export class EnvDocument {
  constructor(source = '', options = {}) {
    this.source = String(source ?? '');
    this.bom = this.source.charCodeAt(0) === 0xFEFF;
    if (this.bom) this.source = this.source.slice(1);
    this.lineEnding = this.source.includes('\r\n') ? '\r\n' : (this.source.includes('\r') ? '\r' : '\n');
    this.lines = this.source.split(/\r\n|\n|\r/);
    this.nodes = [];
    this.options = options;
    this._parse();
  }

  static parse(source, options = {}) {
    return new EnvDocument(source, options);
  }

  clone() {
    return new EnvDocument(this.render(), this.options);
  }

  _parse() {
    for (let index = 0; index < this.lines.length;) {
      const raw = this.lines[index];
      const trimmed = raw.trim();

      if (trimmed === '') {
        this.nodes.push({ type: 'blank', line: index + 1, endLine: index + 1, rawLines: [raw] });
        index++;
        continue;
      }

      if (raw.trimStart().startsWith('#')) {
        this.nodes.push({ type: 'comment', line: index + 1, endLine: index + 1, rawLines: [raw] });
        index++;
        continue;
      }

      const match = raw.match(ASSIGNMENT_RE);
      if (!match) {
        this.nodes.push({ type: 'malformed', line: index + 1, endLine: index + 1, rawLines: [raw], raw });
        index++;
        continue;
      }

      const [, indent, exportPrefix = '', key, beforeEquals, afterEquals, firstRawValue] = match;
      const rawLines = [raw];
      let combinedRawValue = firstRawValue;
      let endIndex = index;
      const firstChar = firstRawValue[0];

      if ((firstChar === '"' || firstChar === "'") && !quoteIsClosed(firstRawValue, firstChar)) {
        while (endIndex + 1 < this.lines.length) {
          endIndex++;
          const continuation = this.lines[endIndex];
          rawLines.push(continuation);
          combinedRawValue += `\n${continuation}`;
          if (quoteIsClosed(combinedRawValue, firstChar)) break;
        }
      }

      const parsed = parseRawValue(combinedRawValue, afterEquals);
      this.nodes.push({
        type: 'assignment',
        line: index + 1,
        endLine: endIndex + 1,
        rawLines,
        indent,
        exportPrefix,
        key,
        beforeEquals,
        afterEquals,
        firstRawValue,
        combinedRawValue,
        ...parsed,
      });
      index = endIndex + 1;
    }
  }

  assignments() {
    return this.nodes.filter((node) => node.type === 'assignment');
  }

  malformed() {
    return this.nodes.filter((node) => node.type === 'malformed');
  }

  groups() {
    const groups = new Map();
    for (const node of this.assignments()) {
      const list = groups.get(node.key) || [];
      list.push(node);
      groups.set(node.key, list);
    }
    return groups;
  }

  effectiveMap(strategy = 'last') {
    const map = Object.create(null);
    for (const [key, nodes] of this.groups()) {
      const selected = strategy === 'first' ? nodes[0] : nodes[nodes.length - 1];
      map[key] = selected?.value ?? '';
    }
    return map;
  }

  duplicateGroups() {
    const output = [];
    for (const [key, nodes] of this.groups()) {
      if (nodes.length < 2) continue;
      output.push({
        key,
        nodes,
        conflicting: new Set(nodes.map((node) => node.value)).size > 1,
      });
    }
    return output;
  }

  render(options = {}) {
    const body = this.nodes
      .filter((node) => node.removed !== true)
      .flatMap((node) => node.rawLines)
      .join(options.lineEnding || this.lineEnding);
    return `${this.bom && options.keepBom !== false ? '\uFEFF' : ''}${body}`;
  }

  dedupe(strategy = 'last') {
    if (!['first', 'last', 'error'].includes(strategy)) {
      throw new Error(`Unsupported duplicate strategy '${strategy}'. Use first, last, or error.`);
    }

    const removed = [];
    for (const group of this.duplicateGroups()) {
      if (strategy === 'error') {
        const error = new Error(`Duplicate environment key requires an explicit strategy: ${group.key}`);
        error.code = 'ENV_DUPLICATE_KEY';
        error.key = group.key;
        throw error;
      }
      const selected = strategy === 'first' ? group.nodes[0] : group.nodes[group.nodes.length - 1];
      for (const node of group.nodes) {
        if (node === selected) continue;
        node.removed = true;
        removed.push({ key: node.key, line: node.line, selectedLine: selected.line });
      }
    }
    return removed;
  }

  fixUnquotedHashValues(mode = 'certain') {
    const fixed = [];
    for (const node of this.assignments()) {
      if (node.removed || !node.rawValue.startsWith('#')) continue;
      const certain = node.afterEquals.length === 0;
      if (mode !== 'all' && !certain) continue;
      node.value = node.rawValue.trim();
      node.quote = '"';
      node.unquotedHashValue = false;
      node.inlineComment = '';
      node.rawLines = [
        `${node.indent}${node.exportPrefix || ''}${node.key}${node.beforeEquals}=${node.afterEquals}${formatEnvValue(node.value)}`,
      ];
      node.endLine = node.line;
      fixed.push({ key: node.key, line: node.line, value: node.value });
    }
    return fixed;
  }

  compactBlankLines(maxConsecutive = 2) {
    const max = Math.max(0, Math.trunc(Number(maxConsecutive) || 0));
    let run = 0;
    let removed = 0;
    for (const node of this.nodes) {
      if (node.removed) continue;
      if (node.type === 'blank') {
        run++;
        if (run > max) {
          node.removed = true;
          removed++;
        }
      } else {
        run = 0;
      }
    }
    return removed;
  }

  set(key, value, options = {}) {
    const normalizedKey = String(key || '').trim();
    if (!/^[A-Za-z_][A-Za-z0-9_.-]*$/.test(normalizedKey)) {
      const error = new Error(`Invalid environment key: ${normalizedKey}`);
      error.code = 'ENV_INVALID_KEY';
      throw error;
    }

    const nodes = this.assignments().filter((node) => !node.removed && node.key === normalizedKey);
    const selected = nodes[nodes.length - 1] || null;
    const formatted = formatEnvValue(value);
    const removed = [];

    if (selected) {
      const comment = options.preserveInlineComment !== false ? selected.inlineComment : '';
      selected.value = String(value ?? '');
      selected.rawValue = formatted;
      selected.quote = formatted.startsWith('"') ? '"' : null;
      selected.unclosedQuote = false;
      selected.unquotedHashValue = false;
      selected.rawLines = [
        `${selected.indent}${selected.exportPrefix || ''}${selected.key}${selected.beforeEquals}=${selected.afterEquals}${formatted}${comment}`,
      ];
      selected.endLine = selected.line;

      if (options.dedupe !== false) {
        for (const node of nodes) {
          if (node === selected) continue;
          node.removed = true;
          removed.push({ key: normalizedKey, line: node.line });
        }
      }

      return { created: false, updatedLine: selected.line, removedDuplicates: removed };
    }

    const assignment = {
      type: 'assignment',
      line: this.lines.length + 1,
      endLine: this.lines.length + 1,
      rawLines: [`${normalizedKey}=${formatted}`],
      indent: '',
      exportPrefix: '',
      key: normalizedKey,
      beforeEquals: '',
      afterEquals: '',
      firstRawValue: formatted,
      combinedRawValue: formatted,
      value: String(value ?? ''),
      rawValue: formatted,
      quote: formatted.startsWith('"') ? '"' : null,
      unclosedQuote: false,
      inlineComment: '',
      unquotedHashValue: false,
    };

    let insertIndex = this.nodes.length;
    while (insertIndex > 0 && this.nodes[insertIndex - 1]?.type === 'blank') insertIndex--;
    if (insertIndex > 0 && this.nodes[insertIndex - 1]?.type !== 'blank') {
      this.nodes.splice(insertIndex, 0, assignment);
    } else {
      this.nodes.splice(insertIndex, 0, assignment);
    }
    return { created: true, updatedLine: assignment.line, removedDuplicates: removed };
  }

  unset(key) {
    const normalizedKey = String(key || '').trim();
    const removed = [];
    for (const node of this.assignments()) {
      if (node.removed || node.key !== normalizedKey) continue;
      node.removed = true;
      removed.push({ key: normalizedKey, line: node.line, endLine: node.endLine });
    }
    return removed;
  }

  createExample(options = {}) {
    const output = this.clone();
    output.dedupe(options.keep || 'last');
    output.fixUnquotedHashValues('certain');

    // Never copy an unparsed line into a shareable example. A malformed line can
    // contain a credential that the key classifier cannot identify safely.
    for (const node of output.nodes) {
      if (node.removed || node.type !== 'malformed') continue;
      node.type = 'comment';
      node.rawLines = [`# [RawNode env:example omitted malformed line ${node.line}]`];
    }

    for (const node of output.assignments()) {
      if (node.removed) continue;
      const classification = classifyKey(node.key, { schema: options.schema || undefined });
      let value = node.value;

      if (classification === 'secret') {
        if (!isReference(value) && value !== '') value = placeholderForKey(node.key);
      } else if (options.blankInternal === true && classification === 'internal') {
        value = '';
      }

      output.set(node.key, value, { dedupe: false, preserveInlineComment: true });
    }

    return output;
  }
}

/**
 * Programmatic service used by the env:* command family.
 */
export class EnvFileManager {
  constructor(app = null, options = {}) {
    this.app = app;
    this.root = path.resolve(options.root || appRoot(app));
    this.maxFileBytes = Math.max(1024, Number(options.maxFileBytes) || DEFAULT_MAX_FILE_BYTES);
    this.backupDirectory = path.resolve(this.root, options.backupDirectory || DEFAULT_BACKUP_DIR);
    this.logger = options.logger || safeResolve(app, 'logger', console) || console;
    this.events = options.events || safeResolve(app, 'events', null);
  }

  resolvePath(candidate = '.env', options = {}) {
    const input = String(candidate || '.env').trim() || '.env';
    const resolved = path.isAbsolute(input) ? path.resolve(input) : path.resolve(this.root, input);
    if (options.allowOutside !== true && !pathIsWithin(this.root, resolved)) {
      const error = new Error(`Environment path escapes application root: ${resolved}`);
      error.code = 'ENV_PATH_OUTSIDE_ROOT';
      throw error;
    }
    return resolved;
  }

  async readDocument(candidate = '.env', options = {}) {
    const filePath = this.resolvePath(candidate, options);
    const linkMetadata = await lstat(filePath);
    if (linkMetadata.isSymbolicLink() && options.allowSymlink !== true) {
      const error = new Error(`Refusing to read symbolic-link environment file without --follow-symlink: ${filePath}`);
      error.code = 'ENV_SYMLINK_REFUSED';
      throw error;
    }
    const metadata = linkMetadata.isSymbolicLink() ? await stat(filePath) : linkMetadata;
    const maxBytes = Math.max(1024, Number(options.maxFileBytes) || this.maxFileBytes);
    if (metadata.size > maxBytes) {
      const error = new Error(`Environment file exceeds ${maxBytes} bytes: ${filePath}`);
      error.code = 'ENV_FILE_TOO_LARGE';
      error.bytes = metadata.size;
      error.maxBytes = maxBytes;
      throw error;
    }
    const source = await readFile(filePath, options.encoding || 'utf8');
    return { filePath, metadata, source, document: EnvDocument.parse(source) };
  }

  async audit(candidate = '.env', options = {}) {
    const environment = normalizeEnvironment(options.env);
    const production = options.production ?? isProductionEnvironment(environment);
    const strict = options.strict === true;
    const { filePath, metadata, source, document } = await this.readDocument(candidate, options);
    const schemaPath = options.schema
      ? this.resolvePath(options.schema, { allowOutside: options.allowOutside })
      : null;
    const schema = options.schemaObject || (schemaPath ? await loadSchemaFile(schemaPath) : null);
    const assignments = document.assignments();
    const effective = document.effectiveMap(options.keep || 'last');
    const issues = [];

    const duplicates = document.duplicateGroups().map((group) => ({
      key: group.key,
      conflicting: group.conflicting,
      occurrences: group.nodes.map((node) => redactOccurrence(node, { schema })),
      selectedLine: group.nodes[group.nodes.length - 1].line,
    }));

    for (const duplicate of duplicates) {
      issues.push(issue(
        'error',
        duplicate.conflicting ? 'ENV_DUPLICATE_CONFLICT' : 'ENV_DUPLICATE_KEY',
        duplicate.conflicting
          ? `${duplicate.key} is declared multiple times with conflicting effective values.`
          : `${duplicate.key} is declared more than once.`,
        {
          key: duplicate.key,
          lines: duplicate.occurrences.map((entry) => entry.line),
          conflicting: duplicate.conflicting,
        },
      ));
    }

    const malformed = document.malformed().map((node) => ({ line: node.line }));
    for (const entry of malformed) {
      issues.push(issue('error', 'ENV_MALFORMED_LINE', `Line ${entry.line} is not a valid environment assignment or comment.`, entry));
    }

    const unquotedHashValues = assignments
      .filter((node) => node.unquotedHashValue)
      .map((node) => ({ key: node.key, line: node.line }));
    for (const entry of unquotedHashValues) {
      issues.push(issue(
        'error',
        'ENV_UNQUOTED_HASH_VALUE',
        `${entry.key} starts with # and is parsed as an empty value. Quote the value.`,
        entry,
      ));
    }

    const unclosedQuotes = assignments
      .filter((node) => node.unclosedQuote)
      .map((node) => ({ key: node.key, line: node.line, endLine: node.endLine }));
    for (const entry of unclosedQuotes) {
      issues.push(issue('error', 'ENV_UNCLOSED_QUOTE', `${entry.key} has an unterminated quoted value.`, entry));
    }

    const nonPortableKeys = assignments
      .filter((node) => !PORTABLE_KEY_RE.test(node.key))
      .map((node) => ({ key: node.key, line: node.line }));
    for (const entry of nonPortableKeys) {
      issues.push(issue('warning', 'ENV_NON_PORTABLE_KEY', `${entry.key} is accepted by RawNode but is not portable to all shells.`, entry));
    }

    const secretEntries = [];
    for (const [key, value] of Object.entries(effective)) {
      if (classifyKey(key, { schema }) !== 'secret') continue;
      const normalized = String(value ?? '').trim();
      let status = 'set';
      if (!normalized) status = 'empty';
      else if (isReference(normalized)) status = 'reference';
      else if (PLACEHOLDERS.has(normalized.toLowerCase())) status = 'placeholder';
      else if (CRITICAL_SECRET_RE.test(key) && (normalized.length < 24 || entropyBits(normalized) < 80)) status = 'weak';

      const entry = {
        key,
        status,
        classification: 'secret',
        value: normalized ? mask(normalized) : '',
      };
      secretEntries.push(entry);

      if (status === 'placeholder') {
        issues.push(issue(production ? 'error' : 'warning', 'ENV_SECRET_PLACEHOLDER', `${key} appears to contain a placeholder secret.`, { key }));
      } else if (status === 'weak') {
        issues.push(issue(production ? 'error' : 'warning', 'ENV_WEAK_SECRET', `${key} appears too short or predictable for its role.`, { key }));
      }
    }

    const mode = metadata.mode & 0o777;
    if ((mode & 0o077) !== 0) {
      issues.push(issue(
        production ? 'error' : 'warning',
        'ENV_FILE_PERMISSIONS_OPEN',
        'Environment file is readable or writable by group/others.',
        { mode: `0${mode.toString(8)}` },
      ));
    }

    let policy = { ok: true, diagnostics: [], errors: [], warnings: [] };
    if (options.policy !== false) {
      policy = await validateEnterprisePolicy(effective, {
        env: environment,
        production,
        schema: schema || undefined,
        files: [filePath],
        warnUnknown: options.warnUnknown === true,
        checkFilePermissions: false,
        ...(isPlainObject(options.policyOptions) ? options.policyOptions : {}),
      });
      for (const diagnostic of policy.diagnostics || []) {
        const level = diagnostic.level === 'warn' ? 'warning' : diagnostic.level;
        const safeDiagnostic = redactDiagnostic(diagnostic, { schema });
        issues.push(issue(level, diagnostic.code || 'DOTENV_POLICY', diagnostic.message || 'Dotenv policy diagnostic.', {
          ...safeDiagnostic,
          value: diagnostic.value === undefined ? undefined : '[redacted]',
          actual: diagnostic.actual === undefined ? undefined : '[redacted]',
          received: diagnostic.received === undefined ? undefined : '[redacted]',
          input: diagnostic.input === undefined ? undefined : '[redacted]',
        }));
      }
    }

    const errors = issues.filter((entry) => entry.severity === 'error');
    const warnings = issues.filter((entry) => entry.severity === 'warning');
    const result = {
      schemaVersion: 1,
      ok: errors.length === 0 && (!strict || warnings.length === 0),
      clean: duplicates.length === 0 && malformed.length === 0 && unquotedHashValues.length === 0 && unclosedQuotes.length === 0,
      strict,
      environment,
      production,
      file: relativeDisplay(this.root, filePath),
      absolutePath: options.includeAbsolutePath === true ? filePath : undefined,
      bytes: metadata.size,
      mode: `0${mode.toString(8)}`,
      lineEnding: document.lineEnding === '\r\n' ? 'crlf' : document.lineEnding === '\r' ? 'cr' : 'lf',
      lines: document.lines.length,
      assignments: assignments.length,
      uniqueKeys: Object.keys(effective).length,
      duplicateKeys: duplicates.length,
      conflictingDuplicateKeys: duplicates.filter((entry) => entry.conflicting).length,
      malformedLines: malformed.length,
      unquotedHashValues: unquotedHashValues.length,
      unclosedQuotes: unclosedQuotes.length,
      nonPortableKeys: nonPortableKeys.length,
      secretKeys: secretEntries.length,
      structuralFingerprint: structuralFingerprint(assignments),
      duplicates,
      malformed,
      hashValues: unquotedHashValues,
      quoteErrors: unclosedQuotes,
      secrets: secretEntries,
      policy: {
        ok: policy.ok !== false,
        errors: (policy.errors || []).length,
        warnings: (policy.warnings || []).length,
      },
      issues,
      summary: {
        errors: errors.length,
        warnings: warnings.length,
        info: issues.filter((entry) => entry.severity === 'info').length,
      },
    };

    this._dispatch('console:env:audited', {
      file: result.file,
      ok: result.ok,
      clean: result.clean,
      summary: result.summary,
    });
    return result;
  }

  async clean(candidate = '.env', options = {}) {
    const sourcePath = this.resolvePath(candidate, options);
    const before = await this.audit(sourcePath, { ...options, includeAbsolutePath: false });
    const { source, document } = await this.readDocument(sourcePath, options);

    if ((before.malformedLines > 0 || before.unclosedQuotes > 0) && options.force !== true) {
      const error = new Error('Refusing to clean a structurally malformed environment file without --force.');
      error.code = 'ENV_CLEAN_UNSAFE_SOURCE';
      error.audit = before;
      throw error;
    }

    const strategy = String(options.keep || 'last').toLowerCase();
    const removedDuplicates = document.dedupe(strategy);
    const fixedHashValues = options.fixHashValues === false
      ? []
      : document.fixUnquotedHashValues(options.fixHashValues === 'all' ? 'all' : 'certain');
    const collapsedBlankLines = options.compact === true
      ? document.compactBlankLines(options.maxBlankLines ?? 2)
      : 0;

    const rendered = document.render({ keepBom: options.keepBom === true });
    const outputCandidate = options.write === true
      ? sourcePath
      : (options.output || `${candidate}.cleaned`);
    const outputPath = this.resolvePath(outputCandidate, options);

    if (outputPath !== sourcePath && await exists(outputPath) && options.force !== true && options.dryRun !== true) {
      const error = new Error(`Output file already exists. Pass --force to replace it: ${outputPath}`);
      error.code = 'ENV_OUTPUT_EXISTS';
      throw error;
    }

    const write = await writeAtomic(outputPath, rendered, {
      dryRun: options.dryRun,
      backup: options.backup !== false,
      backupDir: this.backupDirectory,
      mode: normalizeMode(options.mode, DEFAULT_MODE),
      allowSymlink: options.allowSymlink,
    });

    let after;
    if (options.dryRun === true) {
      const tempDocument = EnvDocument.parse(rendered);
      after = await this._auditDocument(tempDocument, {
        filePath: outputPath,
        source: rendered,
        mode: normalizeMode(options.mode, DEFAULT_MODE),
        env: options.env,
        strict: options.strict,
        schema: options.schema,
        schemaObject: options.schemaObject,
        policy: options.policy,
        warnUnknown: options.warnUnknown,
      });
    } else {
      after = await this.audit(outputPath, options);
    }

    const result = {
      ok: after.ok,
      source: relativeDisplay(this.root, sourcePath),
      output: relativeDisplay(this.root, outputPath),
      changed: source !== rendered || sourcePath !== outputPath,
      dryRun: options.dryRun === true,
      strategy,
      changes: {
        removedDuplicates: removedDuplicates.length,
        fixedHashValues: fixedHashValues.length,
        collapsedBlankLines,
      },
      removedDuplicates,
      fixedHashValues: fixedHashValues.map((entry) => ({ key: entry.key, line: entry.line })),
      write: {
        ...write,
        target: relativeDisplay(this.root, write.target),
        backup: write.backup ? relativeDisplay(this.root, write.backup) : null,
      },
      auditBefore: {
        ok: before.ok,
        duplicateKeys: before.duplicateKeys,
        malformedLines: before.malformedLines,
        unquotedHashValues: before.unquotedHashValues,
        errors: before.summary.errors,
        warnings: before.summary.warnings,
      },
      auditAfter: after,
    };

    this._dispatch('console:env:cleaned', {
      source: result.source,
      output: result.output,
      dryRun: result.dryRun,
      changes: result.changes,
      ok: result.ok,
    });
    return result;
  }

  async install(sourceCandidate = '.env.cleaned', options = {}) {
    const sourcePath = this.resolvePath(sourceCandidate, options);
    const targetPath = this.resolvePath(options.target || '.env', options);
    if (sourcePath === targetPath) {
      const error = new Error('Install source and target must be different files. Use env:clean --write for in-place cleanup.');
      error.code = 'ENV_INSTALL_SAME_FILE';
      throw error;
    }

    const audit = await this.audit(sourcePath, {
      ...options,
      strict: options.strict === true,
      includeAbsolutePath: false,
    });
    if (!audit.ok && options.force !== true) {
      const error = new Error('Refusing to install an environment file that failed audit. Pass --force only after reviewing the report.');
      error.code = 'ENV_INSTALL_AUDIT_FAILED';
      error.audit = audit;
      throw error;
    }

    const { source } = await this.readDocument(sourcePath, options);
    const write = await writeAtomic(targetPath, source, {
      dryRun: options.dryRun,
      backup: options.backup !== false,
      backupDir: this.backupDirectory,
      mode: normalizeMode(options.mode, DEFAULT_MODE),
      allowSymlink: options.allowSymlink,
    });

    let reload = null;
    if (options.reload === true && options.dryRun !== true) reload = await this.reload({ reason: 'console:env:install', file: targetPath, allowOutside: options.allowOutside });

    const result = {
      ok: true,
      source: relativeDisplay(this.root, sourcePath),
      target: relativeDisplay(this.root, targetPath),
      dryRun: options.dryRun === true,
      audit: {
        ok: audit.ok,
        clean: audit.clean,
        errors: audit.summary.errors,
        warnings: audit.summary.warnings,
        structuralFingerprint: audit.structuralFingerprint,
      },
      write: {
        ...write,
        target: relativeDisplay(this.root, write.target),
        backup: write.backup ? relativeDisplay(this.root, write.backup) : null,
      },
      reload,
    };

    this._dispatch('console:env:installed', {
      source: result.source,
      target: result.target,
      dryRun: result.dryRun,
      reloaded: !!reload,
    });
    return result;
  }

  async createExample(candidate = '.env', options = {}) {
    const sourcePath = this.resolvePath(candidate, options);
    const { document } = await this.readDocument(sourcePath, options);
    const malformed = document.malformed();
    const unclosedQuotes = document.assignments().filter((node) => node.unclosedQuote);
    if ((malformed.length || unclosedQuotes.length) && options.force !== true) {
      const error = new Error('Refusing to generate a shareable example from a structurally malformed environment file without --force.');
      error.code = 'ENV_EXAMPLE_UNSAFE_SOURCE';
      error.details = { malformedLines: malformed.length, unclosedQuotes: unclosedQuotes.length };
      throw error;
    }
    const schemaPath = options.schema ? this.resolvePath(options.schema, options) : null;
    const schema = options.schemaObject || (schemaPath ? await loadSchemaFile(schemaPath) : null);
    const example = document.createExample({
      keep: options.keep || 'last',
      schema,
      blankInternal: options.blankInternal === true,
    });
    const outputPath = this.resolvePath(options.output || '.env.example', options);

    if (await exists(outputPath) && options.force !== true && options.dryRun !== true) {
      const error = new Error(`Example file already exists. Pass --force to replace it: ${outputPath}`);
      error.code = 'ENV_OUTPUT_EXISTS';
      throw error;
    }

    const rendered = example.render({ keepBom: false });
    const write = await writeAtomic(outputPath, rendered, {
      dryRun: options.dryRun,
      backup: options.backup !== false,
      backupDir: this.backupDirectory,
      mode: normalizeMode(options.mode, 0o644),
      allowSymlink: options.allowSymlink,
    });
    const result = {
      ok: true,
      source: relativeDisplay(this.root, sourcePath),
      output: relativeDisplay(this.root, outputPath),
      dryRun: options.dryRun === true,
      keys: example.assignments().filter((node) => !node.removed).length,
      sanitizedMalformedLines: malformed.length,
      write: {
        ...write,
        target: relativeDisplay(this.root, write.target),
        backup: write.backup ? relativeDisplay(this.root, write.backup) : null,
      },
    };
    this._dispatch('console:env:example-created', result);
    return result;
  }

  async get(key, candidate = '.env', options = {}) {
    const normalizedKey = String(key || '').trim();
    if (!normalizedKey) throw new Error('Environment key is required.');
    const { filePath, document } = await this.readDocument(candidate, options);
    const map = document.effectiveMap(options.keep || 'last');
    if (!Object.prototype.hasOwnProperty.call(map, normalizedKey)) {
      const error = new Error(`Environment key not found: ${normalizedKey}`);
      error.code = 'ENV_KEY_NOT_FOUND';
      throw error;
    }
    const classification = classifyKey(normalizedKey, { schema: options.schemaObject || undefined });
    const reveal = options.reveal === true;
    return {
      ok: true,
      file: relativeDisplay(this.root, filePath),
      key: normalizedKey,
      classification,
      redacted: classification === 'secret' && !reveal,
      value: classification === 'secret' && !reveal ? mask(map[normalizedKey]) : map[normalizedKey],
    };
  }

  async set(key, value, candidate = '.env', options = {}) {
    const filePath = this.resolvePath(candidate, options);
    let document;
    if (await exists(filePath)) {
      ({ document } = await this.readDocument(filePath, options));
    } else if (options.create !== false) {
      document = EnvDocument.parse('');
    } else {
      const error = new Error(`Environment file not found: ${filePath}`);
      error.code = 'ENOENT';
      throw error;
    }
    const mutation = document.set(key, value, { dedupe: options.dedupe !== false });
    const rendered = document.render({ keepBom: options.keepBom === true });
    const write = await writeAtomic(filePath, rendered, {
      dryRun: options.dryRun,
      backup: options.backup !== false,
      backupDir: this.backupDirectory,
      mode: normalizeMode(options.mode, DEFAULT_MODE),
      allowSymlink: options.allowSymlink,
    });
    let reload = null;
    if (options.reload === true && options.dryRun !== true) reload = await this.reload({ reason: `console:env:set:${key}`, file: filePath, allowOutside: options.allowOutside });
    const classification = classifyKey(key, { schema: options.schemaObject || undefined });
    const result = {
      ok: true,
      file: relativeDisplay(this.root, filePath),
      key,
      classification,
      value: classification === 'secret' ? mask(value) : String(value ?? ''),
      redacted: classification === 'secret',
      dryRun: options.dryRun === true,
      mutation,
      write: {
        ...write,
        target: relativeDisplay(this.root, write.target),
        backup: write.backup ? relativeDisplay(this.root, write.backup) : null,
      },
      reload,
    };
    this._dispatch('console:env:set', { file: result.file, key, dryRun: result.dryRun, classification });
    return result;
  }

  async unset(key, candidate = '.env', options = {}) {
    const filePath = this.resolvePath(candidate, options);
    const { document } = await this.readDocument(filePath, options);
    const removed = document.unset(key);
    if (!removed.length && options.ignoreMissing !== true) {
      const error = new Error(`Environment key not found: ${key}`);
      error.code = 'ENV_KEY_NOT_FOUND';
      throw error;
    }
    const rendered = document.render({ keepBom: options.keepBom === true });
    const write = await writeAtomic(filePath, rendered, {
      dryRun: options.dryRun,
      backup: options.backup !== false,
      backupDir: this.backupDirectory,
      mode: normalizeMode(options.mode, DEFAULT_MODE),
      allowSymlink: options.allowSymlink,
    });
    let reload = null;
    if (options.reload === true && options.dryRun !== true) reload = await this.reload({ reason: `console:env:unset:${key}`, file: filePath, allowOutside: options.allowOutside });
    const result = {
      ok: true,
      file: relativeDisplay(this.root, filePath),
      key,
      removed: removed.length,
      occurrences: removed,
      dryRun: options.dryRun === true,
      write: {
        ...write,
        target: relativeDisplay(this.root, write.target),
        backup: write.backup ? relativeDisplay(this.root, write.backup) : null,
      },
      reload,
    };
    this._dispatch('console:env:unset', { file: result.file, key, removed: result.removed, dryRun: result.dryRun });
    return result;
  }

  async reload(options = {}) {
    const manager = safeResolve(this.app, 'dotenv.manager', null);
    if (manager && typeof manager.reload === 'function') {
      const result = await manager.reload({
        reason: options.reason || 'console:env:reload',
        throwOnError: true,
        override: options.override ?? true,
      });
      return {
        ok: !result?.error,
        provider: 'dotenv.manager',
        health: typeof manager.health === 'function' ? manager.health() : null,
        diagnostics: result?.diagnostics || [],
      };
    }

    const loader = new Dotenv({ maskSensitive: true });
    const filePath = this.resolvePath(options.file || '.env', options);
    const result = await loader.configStream({
      path: filePath,
      override: options.override ?? true,
      enforcePolicy: options.enforcePolicy !== false,
    });
    if (result?.error) throw result.error;
    return {
      ok: true,
      provider: 'direct-dotenv-loader',
      file: relativeDisplay(this.root, filePath),
      keys: Object.keys(result?.parsed || {}).length,
      diagnostics: result?.diagnostics || [],
    };
  }

  async doctor(candidate = '.env', options = {}) {
    const audit = await this.audit(candidate, options);
    const manager = safeResolve(this.app, 'dotenv.manager', null);
    const health = manager && typeof manager.health === 'function' ? manager.health() : null;
    const { document } = await this.readDocument(candidate, options);
    const fileMap = document.effectiveMap('last');
    const runtimeMap = manager && typeof manager.toObject === 'function'
      ? manager.toObject({ redacted: false })
      : process.env;
    const drift = [];

    for (const key of Object.keys(fileMap)) {
      const runtimePresent = Object.prototype.hasOwnProperty.call(runtimeMap, key);
      const differs = runtimePresent && String(runtimeMap[key] ?? '') !== String(fileMap[key] ?? '');
      if (!runtimePresent || differs) {
        drift.push({
          key,
          classification: classifyKey(key),
          runtimePresent,
          differs,
        });
      }
    }

    const strict = options.strict === true;
    const result = {
      ok: audit.ok && (health?.ok ?? true) && (!strict || drift.length === 0),
      audit,
      provider: health ? {
        ok: health.ok,
        status: health.status,
        env: health.env,
        loaded: health.loaded,
        loadedAt: health.loadedAt,
        watcher: health.watcher,
        diagnostics: health.diagnostics || [],
        lastError: health.lastError || null,
      } : null,
      runtimeDrift: {
        count: drift.length,
        entries: drift,
      },
    };
    this._dispatch('console:env:doctor', {
      file: audit.file,
      ok: result.ok,
      audit: audit.summary,
      drift: drift.length,
      provider: result.provider?.status || null,
    });
    return result;
  }

  async _auditDocument(document, options = {}) {
    // Reuse the public audit shape for dry-run output without touching the target.
    const assignments = document.assignments();
    const effective = document.effectiveMap('last');
    const duplicates = document.duplicateGroups();
    const malformed = document.malformed();
    const hashValues = assignments.filter((node) => node.unquotedHashValue);
    const quoteErrors = assignments.filter((node) => node.unclosedQuote);
    const errors = duplicates.length + malformed.length + hashValues.length + quoteErrors.length;
    return {
      schemaVersion: 1,
      ok: errors === 0,
      clean: errors === 0,
      strict: options.strict === true,
      environment: normalizeEnvironment(options.env),
      production: isProductionEnvironment(options.env),
      file: relativeDisplay(this.root, options.filePath),
      bytes: Buffer.byteLength(options.source || document.render()),
      mode: `0${normalizeMode(options.mode, DEFAULT_MODE).toString(8)}`,
      lineEnding: document.lineEnding === '\r\n' ? 'crlf' : document.lineEnding === '\r' ? 'cr' : 'lf',
      lines: document.lines.length,
      assignments: assignments.length,
      uniqueKeys: Object.keys(effective).length,
      duplicateKeys: duplicates.length,
      conflictingDuplicateKeys: duplicates.filter((entry) => entry.conflicting).length,
      malformedLines: malformed.length,
      unquotedHashValues: hashValues.length,
      unclosedQuotes: quoteErrors.length,
      nonPortableKeys: assignments.filter((node) => !PORTABLE_KEY_RE.test(node.key)).length,
      secretKeys: Object.keys(effective).filter((key) => classifyKey(key) === 'secret').length,
      structuralFingerprint: structuralFingerprint(assignments),
      duplicates: duplicates.map((entry) => ({ key: entry.key, conflicting: entry.conflicting })),
      malformed: malformed.map((entry) => ({ line: entry.line })),
      hashValues: hashValues.map((entry) => ({ key: entry.key, line: entry.line })),
      quoteErrors: quoteErrors.map((entry) => ({ key: entry.key, line: entry.line })),
      secrets: [],
      policy: { ok: true, errors: 0, warnings: 0 },
      issues: [],
      summary: { errors, warnings: 0, info: 0 },
    };
  }

  _dispatch(name, payload) {
    try {
      if (this.events && typeof this.events.dispatch === 'function') return this.events.dispatch(name, payload);
      if (this.events && typeof this.events.emit === 'function') return this.events.emit(name, payload);
    } catch (error) {
      try { this.logger?.warn?.('[EnvFileManager] Event dispatch failed.', { event: name, error: error?.message || String(error) }); } catch {}
    }
    return undefined;
  }
}

export function createEnvFileManager(app = null, options = {}) {
  return new EnvFileManager(app, options);
}

export { formatEnvValue, normalizeMode, maskConfig };

export default EnvFileManager;
