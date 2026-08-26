'use strict';

// src/console/env/EnvMigrationManager.js
// Native RawNode console migration engine for monolithic -> layered dotenv layouts.
// Zero external dependencies. Every apply/rollback operation is staged, backed up,
// verified against immutable snapshots, and recoverable through an install manifest.

import crypto from 'node:crypto';
import path from 'node:path';
import { constants as fsConstants } from 'node:fs';
import {
  access,
  chmod,
  cp,
  lstat,
  mkdir,
  open,
  readFile,
  readdir,
  readlink,
  realpath,
  rename,
  rm,
  stat,
} from 'node:fs/promises';

import {
  Dotenv,
  classifyKey,
  diffSnapshots,
} from '#dotenv';

import { EnvDocument } from './EnvFileManager.js';

export const ENV_MIGRATION_FORMAT = 'rawnode-env-modular-migration-v2';
export const ENV_MIGRATION_LAYOUT_VERSION = 1;

const DEFAULT_MANIFEST = '.rawnode-env-install.json';
const DEFAULT_BACKUP_DIRECTORY = '.rawnode-env-backups';
const DEFAULT_STAGE_PREFIX = '.rawnode-env-stage-';
const DEFAULT_SECRET_MODE = 0o600;
const DEFAULT_FILE_MODE = 0o644;
const DEFAULT_DIRECTORY_MODE = 0o700;
const DEFAULT_MAX_FILE_BYTES = 32 * 1024 * 1024;
const BOOTSTRAP_ENV_RE = /^(?:DOTENV_ENV|APP_ENV|NODE_ENV)$/;
const BOOTSTRAP_KEY_RE = /^(?:DOTENV_|APP_ENV$|NODE_ENV$)/;
const REFERENCE_RE = /^\$\{[A-Za-z_][A-Za-z0-9_.-]*(?:(?::-|:-|\?)[^}]*)?\}$/;
const BOOLEAN_OR_NUMBER_RE = /^(?:true|false|yes|no|on|off|enabled|disabled|null|none|-?\d+(?:\.\d+)?)$/i;

const EXPLICIT_SECRET_RE = /(?:^|_)(?:APP_KEY|SECRET(?:S)?|PASSWORD|PASS|PEPPER|PRIVATE_KEY(?:_PEM)?|API_KEY|SIGNING_KEY|ENCRYPTION_KEY|CLIENT_SECRET|REFRESH_TOKEN|ACCESS_TOKEN|WEBHOOK_SECRET(?:S)?|SESSION_KEY_PRIMARY)(?:$|_)/i;
const SECRET_CONNECTION_RE = /^(?:DATABASE_URL|DB_URL|MONGO(?:DB)?_URI|REDIS_URL|WS_REDIS_URL|CACHE_REDIS_URL|SESSION_REDIS_URL)$/i;
const SECRET_POLICY_KEY_RE = /(?:^|_)(?:ENABLED|DISABLED|MODE|DRIVER|FIELD|MIN|MAX|LENGTH|TTL|TIMEOUT|PREFIX|COLLECTION|VERSION|REQUIRE|REQUIRED|RESOLVE|ALLOW|DENY|FAIL|COUNT|LIMIT|BYTES|PATH|FILE|ALGORITHM|ROUNDS|WINDOW|BEFORE|AFTER|SKEW|STATUS|ON_BOOT)(?:$|_)/i;
const SECRET_METADATA_KEY_RE = /(?:^|_)(?:FIELD|FIELD_NAME|KEY_ID|SECRET_ID|PRIMARY_ID|KID|ALGORITHM|VERSION|MODE|DRIVER|PATH|FILE|PREFIX|COLLECTION|HEADER|PARAM|QUERY_KEY)(?:$|_)/i;

const FRAGMENT_ROUTES = Object.freeze([
  {
    file: '00-application.env',
    title: 'Application',
    patterns: [/^(?:APP_|RAWNODE_APP_|PUBLIC_|POS_|API_URL$|GREETING$|SITE_|LOCALE_|LANG$|TIMEZONE_|TZ$)/],
  },
  {
    file: '05-events.env',
    title: 'Events',
    patterns: [/^EVENTS?_/, /^BROADCAST_/],
  },
  {
    file: '10-mongo.env',
    title: 'RawMongo and MongoDB',
    patterns: [/^(?:DB_|DATABASE_|MONGO_|RAWMONGO_)/],
  },
  {
    file: '11-bson.env',
    title: 'BSON',
    patterns: [/^BSON_/],
  },
  {
    file: '12-redis.env',
    title: 'Redis',
    patterns: [/^REDIS_/],
  },
  {
    file: '13-cache.env',
    title: 'Cache',
    patterns: [/^CACHE_/],
  },
  {
    file: '20-hash-jwt.env',
    title: 'Hashing and JWT',
    patterns: [/^(?:HASH_|JWT_)/],
  },
  {
    file: '21-validator.env',
    title: 'Validation',
    patterns: [/^VALIDATOR_/],
  },
  {
    file: '22-auth-access.env',
    title: 'Authentication and Access Control',
    patterns: [/^(?:AUTH_|ACCESS_|RBAC_|ACL_|GUARD_|POLICY_|PERMISSION_|ROLE_)/],
  },
  {
    file: '23-session.env',
    title: 'Sessions and Cookies',
    patterns: [/^(?:SESSION_|COOKIE_|REMEMBER_)/],
  },
  {
    file: '30-http.env',
    title: 'HTTP',
    patterns: [/^(?:HTTP_(?!CLIENT_)|SERVER_|CORS_|CSRF_|RATE_LIMIT_|TRUSTED_PROXY|PROXY_)/],
  },
  {
    file: '31-routes-unified.env',
    title: 'Routing and Unified Server',
    patterns: [/^(?:ROUTE_|ROUTES_|ROUTER_|UNIFIED_)/],
  },
  {
    file: '32-websocket.env',
    title: 'WebSocket',
    patterns: [/^(?:WS_|WEBSOCKET_)/],
  },
  {
    file: '33-tcp.env',
    title: 'TCP',
    patterns: [/^TCP_/],
  },
  {
    file: '34-udp.env',
    title: 'UDP',
    patterns: [/^UDP_/],
  },
  {
    file: '40-view.env',
    title: 'Views and Templates',
    patterns: [/^(?:VIEW_|TEMPLATE_|BLADE_|IMPORTMAP_)/],
  },
  {
    file: '41-live-sdspa.env',
    title: 'Live, SPA, and SDSPA',
    patterns: [/^(?:LIVE_|SDSPA_|SPA_)/],
  },
  {
    file: '42-editor-pwa.env',
    title: 'Editor, PWA, and Assets',
    patterns: [/^(?:EDITOR_|PWA_|ASSET_|ASSETS_)/],
  },
  {
    file: '50-mail.env',
    title: 'Mail and Messaging Integrations',
    patterns: [/^(?:MAIL_|MAILGUN_|SMTP_|EMAIL_|GMAIL_|GOOGLE_|PASSWORD_RESET_)/],
  },
  {
    file: '51-payment.env',
    title: 'Payments',
    patterns: [/^(?:PAYMENT_|STRIPE_|PAYPAL_|FLUTTERWAVE_|SQUARE_|CHECKOUT_)/],
  },
  {
    file: '52-axios.env',
    title: 'Axios and HTTP Clients',
    patterns: [/^(?:AXIOS_|HTTP_CLIENT_)/],
  },
  {
    file: '60-console-pm.env',
    title: 'Console and Process Management',
    patterns: [/^(?:CONSOLE_|CLI_|PM_|PROCESS_MANAGER_)/],
  },
  {
    file: '61-logger-observability.env',
    title: 'Logging and Observability',
    patterns: [/^(?:LOG_|LOGGER_|METRIC_|METRICS_|PROMETHEUS_|TRACE_|TRACING_|OTEL_|OBSERVABILITY_|HEALTH_)/],
  },
  {
    file: '70-faker-fs.env',
    title: 'Faker, Filesystem, and Storage',
    patterns: [/^(?:FAKER_|FS_|FILESYSTEM_|STORAGE_)/],
  },
  {
    file: '71-colors-test.env',
    title: 'Colors and Testing',
    patterns: [/^(?:COLOR_|COLORS_|TEST_|TESTING_)/],
  },
  {
    file: '80-products-kanban-invoice.env',
    title: 'Products, Kanban, and Invoices',
    patterns: [/^(?:PRODUCT_|PRODUCTS_|KANBAN_|INVOICE_)/],
  },
  {
    file: '81-config.env',
    title: 'RawNode Configuration Runtime',
    patterns: [/^(?:CONFIG_|RAWNODE_CONFIG_)/],
  },
  {
    file: '90-misc.env',
    title: 'Uncategorized Compatibility Settings',
    patterns: [/.*/],
  },
]);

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

function normalizeEnvironment(value) {
  return String(value || process.env.DOTENV_ENV || process.env.APP_ENV || process.env.NODE_ENV || 'development').trim().toLowerCase() || 'development';
}

function normalizeMode(value, fallback) {
  if (Number.isInteger(value)) return Math.max(0, Math.min(0o777, value));
  if (value == null || value === '') return fallback;
  const source = String(value).trim().toLowerCase().replace(/^0o/, '').replace(/^0+/, '');
  if (!/^[0-7]{3,4}$/.test(source)) return fallback;
  return Math.max(0, Math.min(0o777, Number.parseInt(source, 8)));
}

function timestampId(date = new Date()) {
  return date.toISOString().replace(/[:.]/g, '-');
}

function stableStringify(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(',')}}`;
}

function sha256(value) {
  return `sha256:${crypto.createHash('sha256').update(value).digest('hex')}`;
}

function hashObject(value) {
  return sha256(stableStringify(value));
}

function relativeDisplay(root, candidate) {
  const relative = path.relative(root, candidate);
  if (!relative || relative === '') return path.basename(candidate);
  if (relative.startsWith('..') || path.isAbsolute(relative)) return candidate;
  return relative.split(path.sep).join('/');
}

function pathInside(root, candidate) {
  const relative = path.relative(root, candidate);
  return relative === '' || (!relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative));
}

function assertInside(root, candidate, label = 'path') {
  if (!pathInside(root, candidate)) {
    const error = new Error(`${label} escapes the application root: ${candidate}`);
    error.code = 'ENV_MIGRATION_PATH_OUTSIDE_ROOT';
    throw error;
  }
}

async function exists(candidate) {
  try {
    await access(candidate, fsConstants.F_OK);
    return true;
  } catch {
    return false;
  }
}

async function assertNotSymlink(candidate, options = {}) {
  try {
    const metadata = await lstat(candidate);
    if (metadata.isSymbolicLink() && options.allowSymlink !== true) {
      const error = new Error(`Refusing to operate on symbolic link: ${candidate}`);
      error.code = 'ENV_MIGRATION_SYMLINK_REJECTED';
      throw error;
    }
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return;
    throw error;
  }
}

async function bestEffortDirectorySync(directory) {
  let handle;
  try {
    handle = await open(directory, 'r');
    await handle.sync();
  } catch {
    // Directory fsync is not uniformly supported.
  } finally {
    try { await handle?.close(); } catch {}
  }
}

async function writeAtomic(file, contents, options = {}) {
  const mode = normalizeMode(options.mode, DEFAULT_FILE_MODE);
  await mkdir(path.dirname(file), { recursive: true, mode: DEFAULT_DIRECTORY_MODE });
  await assertNotSymlink(file, options);

  const temporary = `${file}.${process.pid}.${Date.now()}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  let handle;
  try {
    handle = await open(temporary, 'wx', mode);
    await handle.writeFile(contents, 'utf8');
    await handle.sync();
    await handle.close();
    handle = null;
    await chmod(temporary, mode).catch(() => {});
    await rename(temporary, file);
    await bestEffortDirectorySync(path.dirname(file));
  } catch (error) {
    try { await handle?.close(); } catch {}
    await rm(temporary, { force: true }).catch(() => {});
    throw error;
  }
}

async function copyPath(source, destination) {
  await mkdir(path.dirname(destination), { recursive: true, mode: DEFAULT_DIRECTORY_MODE });
  await cp(source, destination, {
    recursive: true,
    force: true,
    errorOnExist: false,
    preserveTimestamps: true,
  });
}

async function removePath(candidate) {
  await rm(candidate, { recursive: true, force: true });
}

async function fingerprintPath(candidate) {
  let metadata;
  try {
    metadata = await lstat(candidate);
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return null;
    throw error;
  }

  const mode = `0${(metadata.mode & 0o777).toString(8)}`;
  if (metadata.isSymbolicLink()) {
    return hashObject({ type: 'symlink', mode, target: await readlink(candidate) });
  }
  if (metadata.isFile()) {
    return hashObject({
      type: 'file',
      mode,
      bytes: metadata.size,
      content: sha256(await readFile(candidate)),
    });
  }
  if (metadata.isDirectory()) {
    const entries = await readdir(candidate, { withFileTypes: true });
    const children = [];
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      children.push({
        name: entry.name,
        fingerprint: await fingerprintPath(path.join(candidate, entry.name)),
      });
    }
    return hashObject({ type: 'directory', mode, children });
  }

  return hashObject({ type: 'other', mode, bytes: metadata.size });
}

function cloneProcessEnvironment() {
  return { ...process.env };
}

function restoreProcessEnvironment(before) {
  for (const key of Object.keys(process.env)) {
    if (!Object.prototype.hasOwnProperty.call(before, key)) delete process.env[key];
  }
  for (const [key, value] of Object.entries(before || {})) process.env[key] = value;
}

function parseBootstrapScalar(value) {
  let output = String(value || '').trim();
  const quote = output[0];
  if ((quote === '"' || quote === "'") && output.endsWith(quote)) return output.slice(1, -1);
  const comment = output.indexOf(' #');
  if (comment !== -1) output = output.slice(0, comment).trim();
  return output;
}

async function readBootstrapEnvironment(file, fallback = 'development') {
  try {
    const raw = await readFile(file, 'utf8');
    const values = Object.create(null);
    for (const line of raw.split(/\r\n|\n|\r/)) {
      const match = line.trim().match(/^(?:export\s+)?(DOTENV_ENV|APP_ENV|NODE_ENV)\s*=\s*(.*)$/);
      if (match) values[match[1]] = parseBootstrapScalar(match[2]);
    }
    return normalizeEnvironment(values.DOTENV_ENV || values.APP_ENV || values.NODE_ENV || fallback);
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return normalizeEnvironment(fallback);
    throw error;
  }
}

function formatEnvValue(originalValue) {
  const value = String(originalValue ?? '');
  const mustQuote = value === '' || value.trim() !== value || /[\s#="']/.test(value) || value.includes('\n') || value.includes('\r');
  if (!mustQuote) return value;
  const escaped = value
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\r')
    .replace(/\t/g, '\\t');
  return `"${escaped}"`;
}

function placeholderForSecret(key, value) {
  if (REFERENCE_RE.test(String(value || '').trim())) return String(value).trim();
  const upper = String(key || '').toUpperCase();
  if (upper.includes('PRIVATE_KEY')) return '-----BEGIN PRIVATE KEY-----\nchange_me\n-----END PRIVATE KEY-----';
  if (upper.includes('PASSWORD') || upper.endsWith('_PASS') || upper.endsWith('_PWD')) return '';
  if (upper.includes('URI') || upper.includes('URL')) return '';
  return 'change_me_to_a_long_random_secure_string';
}

function isSecretAssignment(key, value) {
  const name = String(key || '').toUpperCase();
  const rawValue = String(value ?? '').trim();

  if (SECRET_CONNECTION_RE.test(name)) return true;

  const explicitlySecret = EXPLICIT_SECRET_RE.test(name);
  if (explicitlySecret) {
    // Names such as AUTH_PASSWORD_FIELD, SESSION_KEY_PRIMARY_ID, and
    // PAYMENT_ENCRYPTION_KEY_ID describe secret metadata, not secret material.
    if (SECRET_METADATA_KEY_RE.test(name)) return false;
    if (SECRET_POLICY_KEY_RE.test(name) && BOOLEAN_OR_NUMBER_RE.test(rawValue)) return false;
    return true;
  }

  // The central classifier is intentionally conservative. Use it only when the
  // key does not look like a policy/limit field and the value is not plainly a
  // boolean or number. This avoids moving AUTH_PASSWORD_MIN_LENGTH and similar
  // operational settings into the secret layer.
  try {
    if (classifyKey(name) === 'secret' && !SECRET_POLICY_KEY_RE.test(name) && !BOOLEAN_OR_NUMBER_RE.test(rawValue)) {
      return true;
    }
  } catch {}

  return false;
}

function routeForKey(key) {
  const normalized = String(key || '').toUpperCase();
  for (const route of FRAGMENT_ROUTES) {
    if (route.patterns.some((pattern) => pattern.test(normalized))) return route;
  }
  return FRAGMENT_ROUTES[FRAGMENT_ROUTES.length - 1];
}

function normalizeGeneratedLines(lines = []) {
  const output = [];
  let blankRun = 0;
  for (const line of lines) {
    const text = String(line ?? '').replace(/[ \t]+$/g, '');
    if (text.trim() === '') {
      blankRun++;
      if (blankRun > 2) continue;
      output.push('');
    } else {
      blankRun = 0;
      output.push(text);
    }
  }
  while (output.length && output[0] === '') output.shift();
  while (output.length && output[output.length - 1] === '') output.pop();
  return output;
}

function generatedHeader(title) {
  return [
    '# =============================================================================',
    `# RawNode modular environment — ${title}`,
    '# Generated by: node raw env:modularize',
    '# =============================================================================',
    '',
  ];
}

function renderGeneratedFile(title, lines = []) {
  return `${normalizeGeneratedLines([...generatedHeader(title), ...lines]).join('\n')}\n`;
}

function renderBootstrapFile(assignments, env) {
  const lines = [
    '# =============================================================================',
    '# RawNode dotenv bootstrap',
    '# This file selects the environment and controls layered dotenv loading.',
    '# Shared values live in .env.d; secrets live in .env.secrets.local.',
    '# =============================================================================',
    '',
  ];

  for (const node of assignments) lines.push(...node.rawLines);
  if (!assignments.some((node) => BOOTSTRAP_ENV_RE.test(node.key))) {
    lines.push(`# No APP_ENV/NODE_ENV was present in the source; loader fallback remains ${env}.`);
  }
  return `${normalizeGeneratedLines(lines).join('\n')}\n`;
}

function renderEnvironmentOverrideFile(env) {
  return `${[
    '# =============================================================================',
    `# RawNode ${env} environment overrides`,
    '# Add only values that differ from shared .env.d defaults.',
    '# =============================================================================',
    '',
  ].join('\n')}\n`;
}

function renderLocalOverrideFile(label) {
  return `${[
    '# =============================================================================',
    `# RawNode ${label}`,
    '# Local overrides are intentionally empty after migration.',
    '# This file is loaded after shared and environment-specific fragments.',
    '# =============================================================================',
    '',
  ].join('\n')}\n`;
}

function renderSecretExample(secretAssignments) {
  const lines = [
    '# =============================================================================',
    '# RawNode secret environment example',
    '# Copy to .env.secrets.local and replace every placeholder securely.',
    '# Never commit .env.secrets.local.',
    '# =============================================================================',
    '',
  ];
  for (const node of secretAssignments) {
    lines.push(`${node.key}=${formatEnvValue(placeholderForSecret(node.key, node.value))}`);
  }
  return `${normalizeGeneratedLines(lines).join('\n')}\n`;
}

function safeExamplePlaceholder(node) {
  const original = String(node?.value ?? '');
  const proposed = placeholderForSecret(node?.key, original);
  if (proposed !== original) return proposed;
  return `change_me_${String(node?.key || 'secret').toLowerCase()}_securely`;
}

function renderSafeExample(document, selectedNodes) {
  const selected = new Set(selectedNodes);
  const secretNodes = selectedNodes.filter((node) => isSecretAssignment(node.key, node.value));
  const lines = [];

  for (const node of document.nodes) {
    if (node.type === 'assignment') {
      // Only the effective occurrence of a duplicated key belongs in the
      // example. This mirrors the exact duplicate policy used by migration.
      if (!selected.has(node)) continue;

      if (isSecretAssignment(node.key, node.value)) {
        const formatted = formatEnvValue(safeExamplePlaceholder(node));
        lines.push(
          `${node.indent || ''}${node.exportPrefix || ''}${node.key}${node.beforeEquals || ''}=`
          + `${node.afterEquals || ''}${formatted}${node.inlineComment || ''}`,
        );
      } else {
        lines.push(...node.rawLines);
      }
      continue;
    }

    if (node.type === 'malformed') {
      // Migration rejects malformed input before this point, but keep this
      // branch defensive so future callers can never copy an unknown secret.
      lines.push(`# [RawNode env:modularize omitted malformed line ${node.line}]`);
      continue;
    }

    lines.push(...node.rawLines);
  }

  let rendered = `${lines.join(document.lineEnding || '\n').replace(/[\r\n]+$/g, '')}\n`;

  // A credential is sometimes repeated in comments or compatibility aliases.
  // Scrub every exact non-reference occurrence after assignment replacement so
  // the shareable example cannot leak it through a comment or another key.
  for (const node of secretNodes) {
    const value = String(node.value || '');
    if (!value || value.length < 4 || REFERENCE_RE.test(value)) continue;
    rendered = rendered.split(value).join('[redacted]');
  }

  return rendered;
}

function assertSafeExample(example, secretAssignments) {
  for (const node of secretAssignments) {
    const value = String(node.value || '');
    if (!value || value.length < 4 || REFERENCE_RE.test(value)) continue;
    if (example.includes(value)) {
      const error = new Error(`Generated .env.example still contains the value of secret-classified key '${node.key}'.`);
      error.code = 'ENV_MIGRATION_EXAMPLE_SECRET_LEAK';
      throw error;
    }
  }
}

function buildFragmentContents(document, selectedNodes) {
  const selected = new Set(selectedNodes);
  const fragments = new Map(FRAGMENT_ROUTES.map((route) => [route.file, { route, lines: [], keys: [] }]));
  const bootstrap = [];
  const secrets = [];
  const secretLines = [];
  let pending = [];

  for (const node of document.nodes) {
    if (node.type === 'blank' || node.type === 'comment') {
      pending.push(...node.rawLines);
      continue;
    }

    if (node.type !== 'assignment' || !selected.has(node)) {
      continue;
    }

    if (BOOTSTRAP_KEY_RE.test(node.key)) {
      bootstrap.push(node);
      pending = [];
      continue;
    }

    if (isSecretAssignment(node.key, node.value)) {
      secrets.push(node);
      if (pending.length) secretLines.push(...pending);
      secretLines.push(...node.rawLines, '');
      pending = [];
      continue;
    }

    const route = routeForKey(node.key);
    const bucket = fragments.get(route.file);
    if (pending.length) bucket.lines.push(...pending);
    bucket.lines.push(...node.rawLines, '');
    bucket.keys.push(node.key);
    pending = [];
  }

  if (pending.length) {
    const misc = fragments.get('90-misc.env');
    misc.lines.push(...pending);
  }

  return { bootstrap, secrets, secretLines, fragments };
}

function selectedAssignments(document, duplicatePolicy = 'error') {
  const groups = document.groups();
  const duplicates = document.duplicateGroups();
  if (duplicates.length && duplicatePolicy === 'error') {
    const error = new Error(`Monolithic source contains ${duplicates.length} duplicate environment key(s); clean it before modularization or pass --duplicate-policy=last.`);
    error.code = 'ENV_MIGRATION_DUPLICATE_KEYS';
    error.duplicates = duplicates.map((entry) => entry.key);
    throw error;
  }

  if (!['error', 'last'].includes(duplicatePolicy)) {
    const error = new Error(`Unsupported duplicate policy '${duplicatePolicy}'. Use error or last.`);
    error.code = 'ENV_MIGRATION_DUPLICATE_POLICY_INVALID';
    throw error;
  }

  const selected = [];
  for (const nodes of groups.values()) selected.push(nodes[nodes.length - 1]);
  selected.sort((a, b) => a.line - b.line);
  return selected;
}

function comparisonReport(left, right) {
  const diff = diffSnapshots(left.snapshot, right.snapshot);
  const unresolved = right.expansion?.unresolved || [];
  const cycles = right.expansion?.cycles || [];
  return {
    equal: diff.changedKeys.length === 0,
    left: left.snapshot.health(),
    right: right.snapshot.health(),
    missing: diff.removed,
    extra: diff.added,
    changed: diff.changed,
    unresolved,
    cycles,
    sourceCount: right.sourcePlan?.sources?.length || right.sourceFiles?.length || 0,
  };
}

async function loadSnapshot(spec, options = {}) {
  const before = cloneProcessEnvironment();
  const monolithic = options.monolithic === true;
  const input = path.resolve(spec);
  const root = monolithic ? path.dirname(input) : input;
  const baseFile = monolithic ? input : path.join(root, '.env');
  const env = normalizeEnvironment(options.env || await readBootstrapEnvironment(baseFile));

  try {
    const loader = new Dotenv({
      enableMetrics: false,
      processEnvBaseline: {},
      maskSensitive: true,
    });

    const result = await loader.configLayeredStream({
      root,
      env,
      baseFile,
      fragments: !monolithic,
      fragmentDirectory: monolithic ? false : path.join(root, '.env.d'),
      environmentDirectory: monolithic ? false : path.join(root, '.env.environments'),
      envFile: monolithic ? false : path.join(root, '.env.environments', `${env}.env`),
      localFile: monolithic ? false : path.join(root, '.env.local'),
      envLocalFile: monolithic ? false : path.join(root, `.env.${env}.local`),
      secretFiles: monolithic ? [] : [path.join(root, '.env.secrets.local')],
      processEnvPrecedence: false,
      policyIncludesProcessEnv: false,
      enforcePolicy: false,
      sameFileDuplicatePolicy: options.sameFileDuplicatePolicy || 'error',
      sameLayerDuplicatePolicy: 'error',
      duplicatePolicy: 'error',
      strictInterpolation: true,
      preserveUnresolved: false,
      enforceRoot: true,
      maxFileBytes: options.maxFileBytes || DEFAULT_MAX_FILE_BYTES,
      override: true,
      unsetRemoved: true,
    });

    if (result?.error) throw result.error;
    if (result?.rejected || result?.errors?.length) {
      const error = result.errors?.[0] || new Error('Environment snapshot was rejected.');
      error.diagnostics = result.diagnostics || [];
      throw error;
    }

    return {
      snapshot: result.snapshot,
      sourceFiles: result.sourceFiles || [],
      sourcePlan: result.plan || loader.sourcePlan?.() || null,
      expansion: result.expansion || null,
      diagnostics: result.diagnostics || [],
    };
  } finally {
    restoreProcessEnvironment(before);
  }
}

async function mergeGitignore(root) {
  const file = path.join(root, '.gitignore');
  const original = await readFile(file, 'utf8').catch((error) => error.code === 'ENOENT' ? '' : Promise.reject(error));
  const additions = [
    '.env.local',
    '.env.*.local',
    '.env.secrets.local',
    '.env.secrets.local.enc',
    '.rawnode-env-install.json',
    '.rawnode-env-backups/',
    '.rawnode-env-stage-*/',
  ];
  const existing = new Set(original.split(/\r?\n/));
  const missing = additions.filter((line) => !existing.has(line));
  if (!missing.length) return original.endsWith('\n') || !original ? original : `${original}\n`;
  const block = [
    '# RawNode modular dotenv local state',
    ...missing,
  ].join('\n');
  return `${original.trimEnd()}${original.trim() ? '\n\n' : ''}${block}\n`;
}

async function resolveRoot(root, fallback) {
  const requested = path.resolve(root || fallback || process.cwd());
  const resolved = await realpath(requested);
  const metadata = await stat(resolved);
  if (!metadata.isDirectory()) throw new Error(`Application root is not a directory: ${resolved}`);
  return resolved;
}

async function readManifest(root, manifestCandidate = DEFAULT_MANIFEST) {
  const manifestPath = path.isAbsolute(manifestCandidate)
    ? path.resolve(manifestCandidate)
    : path.resolve(root, manifestCandidate);
  assertInside(root, manifestPath, 'install manifest');
  if (!await exists(manifestPath)) {
    const error = new Error(`Install manifest not found: ${manifestPath}`);
    error.code = 'ENV_MIGRATION_MANIFEST_NOT_FOUND';
    throw error;
  }
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  if (manifest.format !== ENV_MIGRATION_FORMAT) {
    const error = new Error(`Unsupported environment migration manifest format: ${manifest.format || '<missing>'}`);
    error.code = 'ENV_MIGRATION_MANIFEST_UNSUPPORTED';
    throw error;
  }
  return { manifestPath, manifest };
}

function publicTarget(record) {
  return {
    path: record.relative,
    action: record.action || 'replace',
    existedBefore: record.existed === true || record.existedBefore === true,
  };
}

export class EnvMigrationManager {
  constructor(app = null, options = {}) {
    this.app = app;
    this.root = path.resolve(options.root || appRoot(app));
    this.logger = options.logger || safeResolve(app, 'logger', console) || console;
    this.events = options.events || safeResolve(app, 'events', null);
    this.manifestName = options.manifest || DEFAULT_MANIFEST;
    this.backupDirectory = options.backupDirectory || DEFAULT_BACKUP_DIRECTORY;
    this.stagePrefix = options.stagePrefix || DEFAULT_STAGE_PREFIX;
  }

  async modularize(sourceCandidate = '.env', options = {}) {
    const root = await resolveRoot(options.root, this.root);
    const sourcePath = path.isAbsolute(sourceCandidate)
      ? path.resolve(sourceCandidate)
      : path.resolve(root, sourceCandidate || '.env');
    if (options.allowOutside !== true) assertInside(root, sourcePath, 'monolithic source');
    await assertNotSymlink(sourcePath, options);

    const sourceStat = await stat(sourcePath);
    if (!sourceStat.isFile()) throw new Error(`Monolithic source is not a file: ${sourcePath}`);
    const maxFileBytes = Number(options.maxFileBytes) || DEFAULT_MAX_FILE_BYTES;
    if (sourceStat.size > maxFileBytes) {
      const error = new Error(`Monolithic environment exceeds the ${maxFileBytes}-byte migration limit.`);
      error.code = 'ENV_MIGRATION_SOURCE_TOO_LARGE';
      throw error;
    }

    const raw = await readFile(sourcePath, 'utf8');
    const document = EnvDocument.parse(raw);
    const malformed = document.malformed();
    const unclosed = document.assignments().filter((node) => node.unclosedQuote);
    if (malformed.length || unclosed.length) {
      const error = new Error('Refusing to modularize a structurally malformed environment file. Run node raw env:audit first.');
      error.code = 'ENV_MIGRATION_INVALID_SOURCE';
      error.details = { malformed: malformed.length, unclosedQuotes: unclosed.length };
      throw error;
    }

    const duplicatePolicy = String(options.duplicatePolicy || 'error').toLowerCase();
    const selected = selectedAssignments(document, duplicatePolicy);
    const env = normalizeEnvironment(options.env || await readBootstrapEnvironment(sourcePath));

    const currentFragments = path.join(root, '.env.d');
    if (selected.length <= 32 && await exists(currentFragments) && options.force !== true) {
      const error = new Error('The active root .env already looks like a bootstrap file and .env.d exists. Use env:verify, or pass --force with an explicit monolithic backup source.');
      error.code = 'ENV_MIGRATION_ALREADY_MODULAR';
      throw error;
    }

    const id = timestampId();
    const stageRoot = path.join(root, `${this.stagePrefix}${id}`);
    const backupRoot = path.join(root, this.backupDirectory, id);
    const manifestPath = path.join(root, this.manifestName);
    for (const candidate of [stageRoot, backupRoot, manifestPath]) assertInside(root, candidate, 'migration path');

    const built = buildFragmentContents(document, selected);
    const generated = new Map();
    generated.set('.env', { content: renderBootstrapFile(built.bootstrap, env), mode: DEFAULT_FILE_MODE });

    for (const { route, lines, keys } of built.fragments.values()) {
      if (!keys.length) continue;
      generated.set(path.join('.env.d', route.file), {
        content: renderGeneratedFile(route.title, lines),
        mode: DEFAULT_FILE_MODE,
        keys: [...keys],
      });
    }

    for (const name of ['development', 'testing', 'staging', 'production']) {
      generated.set(path.join('.env.environments', `${name}.env`), {
        content: renderEnvironmentOverrideFile(name),
        mode: DEFAULT_FILE_MODE,
      });
    }

    generated.set('.env.local', {
      content: renderLocalOverrideFile('machine-local overrides'),
      mode: DEFAULT_FILE_MODE,
    });
    generated.set(`.env.${env}.local`, {
      content: renderLocalOverrideFile(`${env} local overrides`),
      mode: DEFAULT_FILE_MODE,
    });

    generated.set('.env.secrets.local', {
      content: renderGeneratedFile('Secrets — local only', built.secretLines),
      mode: normalizeMode(options.secretMode, DEFAULT_SECRET_MODE),
      secret: true,
    });
    generated.set('.env.secrets.example', {
      content: renderSecretExample(built.secrets),
      mode: DEFAULT_FILE_MODE,
    });

    const safeExample = renderSafeExample(document, selected);
    assertSafeExample(safeExample, built.secrets);
    generated.set('.env.example', { content: safeExample, mode: DEFAULT_FILE_MODE });
    generated.set('.gitignore', { content: await mergeGitignore(root), mode: DEFAULT_FILE_MODE });

    await removePath(stageRoot);
    await mkdir(stageRoot, { recursive: true, mode: DEFAULT_DIRECTORY_MODE });
    // Directory layers are first-class install targets even when an application
    // has no keys for one of them yet.
    await mkdir(path.join(stageRoot, '.env.d'), { recursive: true, mode: DEFAULT_DIRECTORY_MODE });
    await mkdir(path.join(stageRoot, '.env.environments'), { recursive: true, mode: DEFAULT_DIRECTORY_MODE });

    try {
      for (const [relative, descriptor] of generated) {
        const staged = path.join(stageRoot, relative);
        assertInside(stageRoot, staged, `staged '${relative}'`);
        await writeAtomic(staged, descriptor.content, { mode: descriptor.mode });
      }

      const left = await loadSnapshot(sourcePath, {
        monolithic: true,
        env,
        maxFileBytes,
        sameFileDuplicatePolicy: duplicatePolicy === 'last' ? 'ignore' : 'error',
      });
      const right = await loadSnapshot(stageRoot, { env, maxFileBytes });
      const equivalence = comparisonReport(left, right);
      const apply = options.apply === true;

      // Install and back up directory layers as whole units. Replacing every
      // fragment individually can leave stale files or empty directories behind,
      // which changes source discovery and makes rollback non-exact.
      const installTargets = [
        '.env',
        '.env.d',
        '.env.environments',
        '.env.local',
        `.env.${env}.local`,
        '.env.secrets.local',
        '.env.secrets.example',
        '.env.example',
        '.gitignore',
      ];
      const targetRecords = installTargets.map((relative) => {
        const descriptor = generated.get(relative);
        const directory = relative === '.env.d' || relative === '.env.environments';
        return {
          relative,
          target: path.join(root, relative),
          staged: path.join(stageRoot, relative),
          action: 'replace',
          mode: directory ? DEFAULT_DIRECTORY_MODE : descriptor?.mode,
          secret: descriptor?.secret === true,
          directory,
        };
      });
      targetRecords.push({
        relative: '.env.secrets.local.enc',
        target: path.join(root, '.env.secrets.local.enc'),
        staged: null,
        action: 'remove',
        mode: null,
        secret: true,
        directory: false,
      });

      const plan = {
        ok: equivalence.equal && equivalence.unresolved.length === 0 && equivalence.cycles.length === 0,
        mode: apply ? 'apply' : 'dry-run',
        root,
        source: relativeDisplay(root, sourcePath),
        environment: env,
        assignments: selected.length,
        bootstrapKeys: built.bootstrap.length,
        secretKeys: built.secrets.length,
        fragments: [...built.fragments.values()].filter((entry) => entry.keys.length > 0).length,
        stageRoot,
        backupRoot,
        manifest: manifestPath,
        equivalence,
        targets: targetRecords.map(publicTarget),
      };

      if (!apply) {
        await removePath(stageRoot);
        this._dispatch('console:env:modularize:planned', {
          root,
          source: plan.source,
          ok: plan.ok,
          assignments: plan.assignments,
          fragments: plan.fragments,
        });
        return plan;
      }

      if (!plan.ok) {
        const error = new Error('Staged modular configuration is not exactly equivalent to the monolithic source. Apply was refused.');
        error.code = 'ENV_MIGRATION_DRIFT';
        error.report = equivalence;
        throw error;
      }

      if (await exists(manifestPath) && options.replaceManifest !== true) {
        const error = new Error(`An active migration manifest already exists: ${manifestPath}. Verify or roll back it before starting another migration.`);
        error.code = 'ENV_MIGRATION_ACTIVE_MANIFEST';
        throw error;
      }

      await mkdir(backupRoot, { recursive: true, mode: DEFAULT_DIRECTORY_MODE });
      const sourceBackupRelative = 'monolithic-source.env';
      const sourceBackup = path.join(backupRoot, sourceBackupRelative);
      await copyPath(sourcePath, sourceBackup);
      await chmod(sourceBackup, DEFAULT_SECRET_MODE).catch(() => {});
      const sourceBackupFingerprint = await fingerprintPath(sourceBackup);

      const touched = [];
      try {
        for (const record of targetRecords) {
          assertInside(root, record.target, `target '${record.relative}'`);
          await assertNotSymlink(record.target, options);
          record.existed = await exists(record.target);
          if (record.existed) {
            const backup = path.join(backupRoot, record.relative);
            await copyPath(record.target, backup);
            record.backupFingerprint = await fingerprintPath(backup);
          } else {
            record.backupFingerprint = null;
          }
        }

        for (const record of targetRecords) {
          await removePath(record.target);
          touched.push(record);
          if (record.action === 'replace') {
            await mkdir(path.dirname(record.target), { recursive: true, mode: DEFAULT_DIRECTORY_MODE });
            await rename(record.staged, record.target);
            if (record.mode != null) await chmod(record.target, record.mode).catch(() => {});
          }
        }

        const active = await loadSnapshot(root, { env, maxFileBytes });
        const postInstall = comparisonReport(left, active);
        if (!postInstall.equal || postInstall.unresolved.length || postInstall.cycles.length) {
          const error = new Error('Installed modular configuration failed post-install equivalence verification.');
          error.code = 'ENV_MIGRATION_POST_INSTALL_VERIFY_FAILED';
          error.report = postInstall;
          throw error;
        }

        for (const record of targetRecords) {
          record.installedFingerprint = await fingerprintPath(record.target);
        }

        const manifest = {
          format: ENV_MIGRATION_FORMAT,
          layoutVersion: ENV_MIGRATION_LAYOUT_VERSION,
          installedAt: new Date().toISOString(),
          id,
          root,
          source: relativeDisplay(root, sourcePath),
          sourceBackup: sourceBackupRelative,
          sourceFileChecksum: sha256(raw),
          sourceBackupFingerprint,
          duplicatePolicy,
          environment: env,
          backupRoot,
          originalChecksum: left.snapshot.checksum,
          modularChecksum: active.snapshot.checksum,
          routeFingerprint: hashObject(FRAGMENT_ROUTES.map((route) => ({ file: route.file, patterns: route.patterns.map(String) }))),
          equivalence: postInstall,
          targets: targetRecords.map((record) => ({
            path: record.relative,
            action: record.action,
            existedBefore: record.existed === true,
            secret: record.secret === true,
            directory: record.directory === true,
            backupFingerprint: record.backupFingerprint || null,
            installedFingerprint: record.installedFingerprint || null,
          })),
        };

        await writeAtomic(path.join(backupRoot, 'install-manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`, { mode: DEFAULT_SECRET_MODE });
        await writeAtomic(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, { mode: DEFAULT_SECRET_MODE });
        await removePath(stageRoot);

        let reload = null;
        if (options.reload === true) reload = await this._reload('console:env:modularize');

        const result = {
          ...plan,
          ok: true,
          installed: true,
          mode: 'apply',
          equivalence: postInstall,
          backupRoot,
          manifest: manifestPath,
          reload,
          targets: manifest.targets,
        };
        this._dispatch('console:env:modularized', {
          root,
          environment: env,
          assignments: selected.length,
          fragments: plan.fragments,
          backupRoot,
          checksum: active.snapshot.checksum,
        });
        return result;
      } catch (error) {
        for (const record of [...touched].reverse()) {
          await removePath(record.target).catch(() => {});
          if (record.existed) {
            const backup = path.join(backupRoot, record.relative);
            if (await exists(backup)) await copyPath(backup, record.target).catch(() => {});
          }
        }
        await removePath(manifestPath).catch(() => {});
        throw error;
      }
    } finally {
      await removePath(stageRoot).catch(() => {});
    }
  }

  async verify(options = {}) {
    const root = await resolveRoot(options.root, this.root);
    const { manifestPath, manifest } = await readManifest(root, options.manifest || this.manifestName);
    const backupRoot = path.resolve(manifest.backupRoot);
    assertInside(root, backupRoot, 'backup root');

    const manifestSourceBackup = manifest.sourceBackup
      ? path.resolve(backupRoot, String(manifest.sourceBackup))
      : path.join(backupRoot, '.env');
    assertInside(backupRoot, manifestSourceBackup, 'manifest source backup');

    let original = options.original
      ? (path.isAbsolute(options.original) ? path.resolve(options.original) : path.resolve(root, options.original))
      : manifestSourceBackup;
    if (options.allowOutside !== true) assertInside(root, original, 'original monolithic environment');
    if (!await exists(original)) {
      const error = new Error(`Original monolithic environment was not found: ${original}`);
      error.code = 'ENV_MIGRATION_ORIGINAL_NOT_FOUND';
      throw error;
    }

    const env = normalizeEnvironment(options.env || manifest.environment || await readBootstrapEnvironment(path.join(root, '.env')));
    const originalDuplicatePolicy = String(options.duplicatePolicy || manifest.duplicatePolicy || 'error').toLowerCase();
    const left = await loadSnapshot(original, {
      monolithic: true,
      env,
      maxFileBytes: options.maxFileBytes,
      sameFileDuplicatePolicy: originalDuplicatePolicy === 'last' ? 'ignore' : 'error',
    });
    const right = await loadSnapshot(root, { env, maxFileBytes: options.maxFileBytes });
    const report = comparisonReport(left, right);

    let secretMode = null;
    const secretFile = path.join(root, '.env.secrets.local');
    if (await exists(secretFile)) {
      const metadata = await stat(secretFile);
      secretMode = `0${(metadata.mode & 0o777).toString(8)}`;
    }

    const originalFileChecksum = sha256(await readFile(original));
    const usingManifestSourceBackup = path.resolve(original) === manifestSourceBackup;
    const originalSourceFingerprint = usingManifestSourceBackup
      ? await fingerprintPath(original)
      : null;

    const output = {
      ...report,
      ok: report.equal && report.unresolved.length === 0 && report.cycles.length === 0 && (secretMode === null || secretMode === '0600'),
      root,
      environment: env,
      original: relativeDisplay(root, original),
      manifest: relativeDisplay(root, manifestPath),
      backupRoot: relativeDisplay(root, backupRoot),
      expectedOriginalChecksum: manifest.originalChecksum || null,
      expectedModularChecksum: manifest.modularChecksum || null,
      expectedSourceFileChecksum: manifest.sourceFileChecksum || null,
      originalFileChecksum,
      originalChecksumMatches: !manifest.originalChecksum || manifest.originalChecksum === left.snapshot.checksum,
      modularChecksumMatches: !manifest.modularChecksum || manifest.modularChecksum === right.snapshot.checksum,
      sourceFileChecksumMatches: !manifest.sourceFileChecksum || manifest.sourceFileChecksum === originalFileChecksum,
      sourceBackupFingerprintMatches: !usingManifestSourceBackup
        || !manifest.sourceBackupFingerprint
        || manifest.sourceBackupFingerprint === originalSourceFingerprint,
      secretFileMode: secretMode,
      secretFilePermissionsOk: secretMode === null || secretMode === '0600',
    };
    output.ok = output.ok
      && output.originalChecksumMatches
      && output.modularChecksumMatches
      && output.sourceFileChecksumMatches
      && output.sourceBackupFingerprintMatches;

    this._dispatch('console:env:verified', {
      root,
      ok: output.ok,
      missing: output.missing.length,
      extra: output.extra.length,
      changed: output.changed.length,
    });
    return output;
  }

  async rollback(options = {}) {
    const root = await resolveRoot(options.root, this.root);
    const apply = options.apply === true;
    const { manifestPath, manifest } = await readManifest(root, options.manifest || this.manifestName);
    const backupRoot = path.resolve(manifest.backupRoot);
    assertInside(root, backupRoot, 'backup root');
    if (!await exists(backupRoot)) {
      const error = new Error(`Migration backup directory not found: ${backupRoot}`);
      error.code = 'ENV_MIGRATION_BACKUP_NOT_FOUND';
      throw error;
    }

    const targets = (manifest.targets || []).map((item) => {
      const target = path.join(root, item.path);
      const backup = path.join(backupRoot, item.path);
      assertInside(root, target, `target '${item.path}'`);
      assertInside(backupRoot, backup, `backup '${item.path}'`);
      return {
        path: item.path,
        action: item.action || 'replace',
        existedBefore: item.existedBefore === true,
        target,
        backup,
        backupFingerprint: item.backupFingerprint || null,
        installedFingerprint: item.installedFingerprint || null,
      };
    });

    for (const item of targets) {
      item.currentFingerprint = await fingerprintPath(item.target);
      item.changedSinceInstall = !!item.installedFingerprint
        && item.currentFingerprint !== item.installedFingerprint;
    }

    const preview = {
      ok: true,
      mode: apply ? 'apply' : 'dry-run',
      root,
      environment: manifest.environment || null,
      installedAt: manifest.installedAt || null,
      manifest: relativeDisplay(root, manifestPath),
      backupRoot: relativeDisplay(root, backupRoot),
      targets: targets.map((item) => ({
        path: item.path,
        restore: item.existedBefore,
        remove: !item.existedBefore,
        changedSinceInstall: item.changedSinceInstall,
      })),
    };

    if (!apply) {
      this._dispatch('console:env:rollback:planned', {
        root,
        backupRoot,
        targets: targets.length,
      });
      return preview;
    }

    const safetyRoot = path.join(root, this.backupDirectory, `pre-rollback-${timestampId()}`);
    assertInside(root, safetyRoot, 'pre-rollback safety root');
    await mkdir(safetyRoot, { recursive: true, mode: DEFAULT_DIRECTORY_MODE });
    const changed = [];

    try {
      for (const item of targets) {
        await assertNotSymlink(item.target, options);
        if (await exists(item.target)) await copyPath(item.target, path.join(safetyRoot, item.path));

        await removePath(item.target);
        changed.push(item);
        if (item.existedBefore) {
          if (!await exists(item.backup)) {
            const error = new Error(`Expected rollback backup is missing: ${item.backup}`);
            error.code = 'ENV_MIGRATION_TARGET_BACKUP_MISSING';
            throw error;
          }
          await copyPath(item.backup, item.target);
        }
      }

      const restorationChecks = [];
      for (const item of targets) {
        const actualFingerprint = await fingerprintPath(item.target);
        const expectedFingerprint = item.existedBefore ? item.backupFingerprint : null;
        const matches = item.backupFingerprint
          ? actualFingerprint === expectedFingerprint
          : (item.existedBefore ? actualFingerprint !== null : actualFingerprint === null);
        restorationChecks.push({ path: item.path, matches });
        if (!matches) {
          const error = new Error(`Rollback verification failed for '${item.path}'.`);
          error.code = 'ENV_MIGRATION_ROLLBACK_VERIFY_FAILED';
          error.path = item.path;
          throw error;
        }
      }

      const archivedManifest = path.join(root, `.rawnode-env-install.rolled-back-${timestampId()}.json`);
      const rollbackRecord = {
        ...manifest,
        rolledBackAt: new Date().toISOString(),
        rollbackSafetyRoot: safetyRoot,
        restorationVerified: true,
        restorationChecks,
      };
      await writeAtomic(archivedManifest, `${JSON.stringify(rollbackRecord, null, 2)}\n`, { mode: DEFAULT_SECRET_MODE });
      await removePath(manifestPath);

      let reload = null;
      if (options.reload === true) reload = await this._reload('console:env:rollback');

      const result = {
        ...preview,
        ok: true,
        rolledBack: true,
        mode: 'apply',
        rollbackSafetyRoot: relativeDisplay(root, safetyRoot),
        archivedManifest: relativeDisplay(root, archivedManifest),
        restorationVerified: true,
        restorationChecks,
        restored: targets.filter((item) => item.existedBefore).map((item) => item.path),
        removed: targets.filter((item) => !item.existedBefore).map((item) => item.path),
        reload,
      };
      this._dispatch('console:env:rolled-back', {
        root,
        backupRoot,
        safetyRoot,
        restored: result.restored.length,
        removed: result.removed.length,
      });
      return result;
    } catch (error) {
      for (const item of [...changed].reverse()) {
        await removePath(item.target).catch(() => {});
        const safety = path.join(safetyRoot, item.path);
        if (await exists(safety)) await copyPath(safety, item.target).catch(() => {});
      }
      throw error;
    }
  }

  async status(options = {}) {
    const root = await resolveRoot(options.root, this.root);
    const manifestPath = path.join(root, options.manifest || this.manifestName);
    if (!await exists(manifestPath)) {
      return {
        ok: true,
        installed: false,
        root,
        manifest: relativeDisplay(root, manifestPath),
      };
    }
    const { manifest } = await readManifest(root, options.manifest || this.manifestName);
    return {
      ok: true,
      installed: true,
      root,
      manifest: relativeDisplay(root, manifestPath),
      installedAt: manifest.installedAt || null,
      environment: manifest.environment || null,
      backupRoot: relativeDisplay(root, path.resolve(manifest.backupRoot)),
      targetCount: Array.isArray(manifest.targets) ? manifest.targets.length : 0,
      originalChecksum: manifest.originalChecksum || null,
      modularChecksum: manifest.modularChecksum || null,
    };
  }

  async _reload(reason) {
    const manager = safeResolve(this.app, 'dotenv.manager', null);
    if (!manager || typeof manager.reload !== 'function') return null;
    try {
      const result = await manager.reload({ reason, throwOnError: true, override: true });
      return { ok: !result?.error, diagnostics: result?.diagnostics || [] };
    } catch (error) {
      return { ok: false, error: { name: error.name || 'Error', message: error.message || String(error), code: error.code } };
    }
  }

  _dispatch(name, payload) {
    try {
      if (this.events && typeof this.events.dispatch === 'function') return this.events.dispatch(name, payload);
      if (this.events && typeof this.events.emit === 'function') return this.events.emit(name, payload);
    } catch (error) {
      try { this.logger?.warn?.('[EnvMigrationManager] Event dispatch failed.', { event: name, error: error?.message || String(error) }); } catch {}
    }
    return undefined;
  }
}

export function createEnvMigrationManager(app = null, options = {}) {
  return new EnvMigrationManager(app, options);
}

export default EnvMigrationManager;
