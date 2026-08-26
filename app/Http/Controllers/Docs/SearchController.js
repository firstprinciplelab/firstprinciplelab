'use strict';

import { readFile, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import docsConfig from '#configs/docs.js';

const INDEX_STATE = {
  entries: Object.freeze([]),
  builtAt: 0,
  buildPromise: null,
  lastError: null,
  scannedDocuments: 0,
  scannedBytes: 0,
  skippedDocuments: 0,
  indexErrors: 0,
};

const GROUP_ICONS = Object.freeze({
  Architecture: 'tabler-arrows-split-2',
  Auth: 'tabler-lock',
  Data: 'tabler-database',
  Foundation: 'tabler-building-arch',
  Frontend: 'tabler-browser',
  Networking: 'tabler-route',
  Operations: 'tabler-activity',
  Realtime: 'tabler-broadcast',
  Security: 'tabler-shield-lock',
  Services: 'tabler-box-multiple',
});

function clean(value) {
  return String(value ?? '').trim();
}

function clampInteger(value, fallback, minimum, maximum) {
  const number = Number(value);
  return Number.isSafeInteger(number)
    ? Math.max(minimum, Math.min(maximum, number))
    : fallback;
}

function requestInput(req, name) {
  try {
    if (typeof req?.input === 'function') {
      const value = req.input(name);
      if (value !== undefined) return value;
    }
  } catch {}

  if (req?.query && Object.prototype.hasOwnProperty.call(req.query, name)) {
    return req.query[name];
  }

  try {
    return new URL(req?.url || '/', 'http://rawnode.local').searchParams.get(name);
  } catch {
    return undefined;
  }
}

function normalizeSearchText(value) {
  return clean(value)
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}_.:#@/\-]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function humanize(value) {
  return clean(value)
    .replace(/\.[^.]+$/, '')
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (character) => character.toUpperCase());
}

function parseFrontMatter(source) {
  const input = String(source || '').replace(/\r\n?/g, '\n');
  if (!input.startsWith('---\n')) return { attributes: {}, body: input };

  const end = input.indexOf('\n---\n', 4);
  if (end === -1) return { attributes: {}, body: input };

  const attributes = Object.create(null);
  const block = input.slice(4, end);
  for (const line of block.split('\n')) {
    const separator = line.indexOf(':');
    if (separator <= 0) continue;
    const key = clean(line.slice(0, separator)).toLowerCase();
    let value = clean(line.slice(separator + 1));
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (key) attributes[key] = value;
  }

  return { attributes, body: input.slice(end + 5) };
}

function plainText(source) {
  return String(source || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/@(?:extends|include|section|endsection|yield|stack|push|if|endif|foreach|endforeach)\b[^\n]*/gi, ' ')
    .replace(/\{\{[\s\S]*?\}\}/g, ' ')
    .replace(/[#>*_~\[\](){}|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractTitle(body, attributes, fallback) {
  if (attributes.title) return clean(attributes.title);

  const section = body.match(/@section\(\s*['"]title['"]\s*\)\s*([^\n@<]+)/i);
  if (section?.[1]) return clean(section[1]);

  const markdown = body.match(/^#\s+(.+)$/m);
  if (markdown?.[1]) return clean(markdown[1].replace(/[`*_]/g, ''));

  const heading = body.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i);
  if (heading?.[1]) return plainText(heading[1]);

  return humanize(fallback);
}

function extractDescription(body, attributes) {
  if (attributes.description) return clean(attributes.description).slice(0, 240);

  const section = body.match(/@section\(\s*['"]description['"]\s*\)\s*([^\n@<]+)/i);
  if (section?.[1]) return clean(section[1]).slice(0, 240);

  const text = plainText(body);
  if (!text) return '';
  const sentence = text.match(/^(.{24,240}?[.!?])(?:\s|$)/)?.[1];
  return clean(sentence || text.slice(0, 240));
}

function extractHeadings(body) {
  const headings = [];
  for (const match of body.matchAll(/^#{2,4}\s+(.+)$/gm)) {
    headings.push(clean(match[1].replace(/[`*_]/g, '')));
    if (headings.length >= 32) break;
  }
  for (const match of body.matchAll(/<h[2-4]\b[^>]*>([\s\S]*?)<\/h[2-4]>/gi)) {
    headings.push(plainText(match[1]));
    if (headings.length >= 32) break;
  }
  return headings.filter(Boolean);
}

function routeFromFile(file, root) {
  const relative = path.relative(root, file).split(path.sep).join('/');
  const extension = path.extname(relative);
  let route = relative.slice(0, extension ? -extension.length : undefined);
  route = route.replace(/\/(?:index|home)$/i, '').replace(/^(?:index|home)$/i, '');
  route = route.replace(/^1\.x\//i, '').replace(/^docs\//i, '');
  return route
    ? `${docsConfig.basePath}/${route.replace(/^\/+|\/+$/g, '')}`
    : docsConfig.basePath;
}

function groupForRoute(route) {
  const value = route.toLowerCase();
  if (/\/(auth|access|jwt|hash|session|validator)(?:\/|$)/.test(value)) return 'Security';
  if (/\/(rawmongo|bson|redis|cache|database)(?:\/|$)/.test(value)) return 'Data';
  if (/\/(reactive|live|view|editor|frontend)(?:\/|$)/.test(value)) return 'Frontend';
  if (/\/(ws|websocket|tcp|udp|http|routes|routing|unified|servers)(?:\/|$)/.test(value)) return 'Networking';
  if (/\/(events|logger|console|cli|pm|config|dotenv|test|faker)(?:\/|$)/.test(value)) return 'Operations';
  if (/\/(mail|payment|phone|fs|mime|services)(?:\/|$)/.test(value)) return 'Services';
  if (/\/(architecture|isomorphism|philosophy)(?:\/|$)/.test(value)) return 'Architecture';
  return 'Foundation';
}

function iconForGroup(group) {
  return GROUP_ICONS[group] || 'tabler-file-text';
}

function staticEntries() {
  const base = docsConfig.basePath;
  return [
    ['Quick Start', `${base}/quick-start`, 'Foundation', 'Install RawNode and build the first application.'],
    ['Application Lifecycle', `${base}#primitive-foundation`, 'Foundation', 'Bootstrap, providers, dependency injection, and shutdown.'],
    ['Unified Server', `${base}#primitive-unified`, 'Networking', 'HTTP, WebSocket, TCP, and UDP through one coordinated runtime.'],
    ['Routing', `${base}#primitive-group-networking`, 'Networking', 'Protocol-native routes, middleware, controllers, and constraints.'],
    ['RawMongo', `${base}/rawmongo`, 'Data', 'Native MongoDB wire protocol, BSON, models, and migrations.'],
    ['Redis', `${base}#primitive-redis`, 'Data', 'High-throughput Redis client, streams, pub/sub, and primitives.'],
    ['Reactive', `${base}#primitive-reactive`, 'Frontend', 'Browser-native state, routing, persistence, and MVC.'],
    ['Live', `${base}#primitive-live`, 'Realtime', 'Server-authoritative realtime components and SDSPA pages.'],
    ['Authentication and Access', `${base}#primitive-group-security`, 'Security', 'Guards, policies, RBAC, JWT, hashing, and sessions.'],
    ['CLI and Console', `${base}#primitive-console`, 'Operations', 'Scaffolding, diagnostics, route inspection, and application commands.'],
  ].map(([title, url, group, description]) => Object.freeze({
    title,
    url,
    group,
    description,
    icon: iconForGroup(group),
    headings: Object.freeze([]),
    titleSearch: normalizeSearchText(title),
    descriptionSearch: normalizeSearchText(description),
    urlSearch: normalizeSearchText(url),
    headingsSearch: '',
    keywords: normalizeSearchText(`${title} ${group} ${description}`),
    searchText: normalizeSearchText(`${title} ${group} ${description} ${url}`),
    source: 'curated',
  }));
}

async function discoverFiles(root, options) {
  const files = [];
  const ignored = new Set(options.ignoredDirectories.map((entry) => entry.toLowerCase()));
  const extensions = new Set(options.extensions);
  const stack = [root];

  while (stack.length && files.length < options.maxDocuments) {
    const directory = stack.pop();
    let entries;
    try {
      entries = await readdir(directory, { withFileTypes: true });
    } catch (error) {
      if (error?.code === 'ENOENT' && directory !== root) continue;
      if (error?.code === 'ENOENT') {
        throw Object.assign(
          new Error(`Documentation search root does not exist: ${root}`),
          { code: 'DOCS_SEARCH_ROOT_MISSING', root },
        );
      }
      throw error;
    }

    entries.sort((left, right) => left.name.localeCompare(right.name));
    for (const entry of entries) {
      if (files.length >= options.maxDocuments) break;
      if (!entry.name || entry.name.startsWith('.')) continue;
      const absolute = path.join(directory, entry.name);
      if (entry.isDirectory()) {
        if (!ignored.has(entry.name.toLowerCase())) stack.push(absolute);
        continue;
      }
      if (!entry.isFile() || entry.name.startsWith('_')) continue;
      if (extensions.has(path.extname(entry.name).toLowerCase())) files.push(absolute);
    }
  }

  return files;
}

async function indexDocument(file, root, options) {
  const info = await stat(file);
  if (!info.isFile() || info.size > options.maxFileBytes) return null;

  const source = await readFile(file, 'utf8');
  const { attributes, body } = parseFrontMatter(source);
  const relative = path.relative(root, file);
  const title = extractTitle(body, attributes, path.basename(relative));
  const description = extractDescription(body, attributes);
  const headings = extractHeadings(body);
  const url = routeFromFile(file, root);
  const group = clean(attributes.group || attributes.section) || groupForRoute(url);
  const keywordSource = [
    attributes.keywords,
    attributes.tags,
    title,
    description,
    headings.join(' '),
    relative,
  ].filter(Boolean).join(' ');
  const searchableBody = plainText(body).slice(0, 64 * 1024);

  return Object.freeze({
    title,
    url,
    group,
    description,
    icon: iconForGroup(group),
    headings: Object.freeze(headings),
    titleSearch: normalizeSearchText(title),
    descriptionSearch: normalizeSearchText(description),
    urlSearch: normalizeSearchText(url),
    headingsSearch: normalizeSearchText(headings.join(' ')),
    keywords: normalizeSearchText(keywordSource),
    searchText: normalizeSearchText(`${keywordSource} ${searchableBody}`),
    source: relative.split(path.sep).join('/'),
    modifiedAt: info.mtimeMs,
    bytes: info.size,
  });
}

async function buildIndex(options = docsConfig.search) {
  const root = path.resolve(process.cwd(), options.root);
  const entries = [...staticEntries()];
  const seenUrls = new Set(entries.map((entry) => entry.url));
  const files = await discoverFiles(root, options);
  let scannedBytes = 0;
  let scannedDocuments = 0;
  let skippedDocuments = 0;
  let indexErrors = 0;

  for (let index = 0; index < files.length; index++) {
    if (scannedBytes >= options.maxIndexBytes) break;

    let entry = null;
    try {
      entry = await indexDocument(files[index], root, options);
    } catch {
      indexErrors += 1;
    }

    if (!entry) {
      skippedDocuments += 1;
    } else if (scannedBytes + entry.bytes <= options.maxIndexBytes) {
      scannedBytes += entry.bytes;
      scannedDocuments += 1;
      if (seenUrls.has(entry.url)) {
        const existingIndex = entries.findIndex((candidate) => candidate.url === entry.url);
        if (existingIndex >= 0) entries[existingIndex] = entry;
      } else {
        entries.push(entry);
        seenUrls.add(entry.url);
      }
    } else {
      skippedDocuments += 1;
    }

    if ((index + 1) % options.cooperativeBatchSize === 0) {
      await new Promise((resolve) => setImmediate(resolve));
    }
  }

  return Object.freeze({
    entries: Object.freeze(entries),
    scannedBytes,
    scannedDocuments,
    skippedDocuments,
    indexErrors,
  });
}

export async function buildDocumentationIndex(options = {}) {
  const normalized = {
    ...docsConfig.search,
    ...options,
    extensions: Object.freeze([
      ...(options.extensions || docsConfig.search.extensions),
    ]),
    ignoredDirectories: Object.freeze([
      ...(options.ignoredDirectories || docsConfig.search.ignoredDirectories),
    ]),
  };
  return buildIndex(normalized);
}

async function getIndex(force = false) {
  const now = Date.now();
  const fresh = INDEX_STATE.entries.length > 0
    && now - INDEX_STATE.builtAt < docsConfig.search.cacheTtlMs;
  if (!force && fresh) return INDEX_STATE.entries;
  if (INDEX_STATE.buildPromise) return INDEX_STATE.buildPromise;

  INDEX_STATE.buildPromise = buildIndex()
    .then((result) => {
      INDEX_STATE.entries = result.entries;
      INDEX_STATE.scannedBytes = result.scannedBytes;
      INDEX_STATE.scannedDocuments = result.scannedDocuments;
      INDEX_STATE.skippedDocuments = result.skippedDocuments;
      INDEX_STATE.indexErrors = result.indexErrors;
      INDEX_STATE.builtAt = Date.now();
      INDEX_STATE.lastError = null;
      return INDEX_STATE.entries;
    })
    .catch((error) => {
      INDEX_STATE.lastError = error;
      if (!INDEX_STATE.entries.length) INDEX_STATE.entries = Object.freeze(staticEntries());
      INDEX_STATE.builtAt = Date.now();
      return INDEX_STATE.entries;
    })
    .finally(() => {
      INDEX_STATE.buildPromise = null;
    });

  return INDEX_STATE.buildPromise;
}

function occurrences(haystack, needle, maximum = 8) {
  if (!haystack || !needle) return 0;
  let count = 0;
  let index = 0;
  while (count < maximum && (index = haystack.indexOf(needle, index)) !== -1) {
    count += 1;
    index += needle.length;
  }
  return count;
}

function scoreEntry(entry, query, tokens) {
  const title = entry.titleSearch || normalizeSearchText(entry.title);
  const description = entry.descriptionSearch || normalizeSearchText(entry.description);
  const url = entry.urlSearch || normalizeSearchText(entry.url);
  const headings = entry.headingsSearch || normalizeSearchText(entry.headings.join(' '));
  const keywords = entry.keywords || '';
  const text = entry.searchText || '';
  let score = 0;

  if (title === query) score += 2_000;
  else if (title.startsWith(query)) score += 1_100;
  else if (title.includes(query)) score += 750;

  if (headings.includes(query)) score += 500;
  if (keywords.includes(query)) score += 350;
  if (url.includes(query)) score += 260;
  if (description.includes(query)) score += 180;
  score += occurrences(text, query, 6) * 30;

  let matchedTokens = 0;
  for (const token of tokens) {
    let tokenScore = 0;
    if (title.includes(token)) tokenScore = 180;
    else if (headings.includes(token)) tokenScore = 120;
    else if (keywords.includes(token)) tokenScore = 90;
    else if (url.includes(token)) tokenScore = 70;
    else if (description.includes(token)) tokenScore = 45;
    else if (text.includes(token)) tokenScore = 15;
    if (tokenScore) matchedTokens += 1;
    score += tokenScore;
  }

  if (tokens.length > 1 && matchedTokens === tokens.length) score += 240;
  if (matchedTokens === 0 && !title.includes(query) && !text.includes(query)) return 0;
  return score;
}

export function searchDocumentationIndex(entries, rawQuery, limit = 16) {
  const query = normalizeSearchText(rawQuery);
  if (!query) return [];
  const tokens = [...new Set(query.split(' ').filter((token) => token.length > 1))].slice(0, 12);

  return entries
    .map((entry) => ({ entry, score: scoreEntry(entry, query, tokens) }))
    .filter((candidate) => candidate.score > 0)
    .sort((left, right) => right.score - left.score || left.entry.title.localeCompare(right.entry.title))
    .slice(0, limit)
    .map(({ entry, score }) => ({
      title: entry.title,
      url: entry.url,
      group: entry.group,
      description: entry.description,
      icon: entry.icon,
      score,
    }));
}

export async function searchDocumentationIndexAsync(
  entries,
  rawQuery,
  limit = 16,
  options = {},
) {
  const query = normalizeSearchText(rawQuery);
  if (!query) return [];

  const tokens = [...new Set(query.split(' ').filter((token) => token.length > 1))]
    .slice(0, 12);
  const batchSize = clampInteger(
    options.batchSize,
    docsConfig.search.cooperativeBatchSize,
    1,
    1_000,
  );
  const retained = Math.max(limit * 4, limit);
  const candidates = [];

  for (let index = 0; index < entries.length; index++) {
    options.throwIfAborted?.();
    const entry = entries[index];
    const score = scoreEntry(entry, query, tokens);
    if (score > 0) candidates.push({ entry, score });

    if (candidates.length > retained * 2) {
      candidates.sort((left, right) => (
        right.score - left.score
        || left.entry.title.localeCompare(right.entry.title)
      ));
      candidates.length = retained;
    }

    if ((index + 1) % batchSize === 0) {
      await new Promise((resolve) => setImmediate(resolve));
    }
  }

  candidates.sort((left, right) => (
    right.score - left.score
    || left.entry.title.localeCompare(right.entry.title)
  ));

  return candidates.slice(0, limit).map(({ entry, score }) => ({
    title: entry.title,
    url: entry.url,
    group: entry.group,
    description: entry.description,
    icon: entry.icon,
    score,
  }));
}

export function resetDocumentationSearchIndex() {
  INDEX_STATE.entries = Object.freeze([]);
  INDEX_STATE.builtAt = 0;
  INDEX_STATE.buildPromise = null;
  INDEX_STATE.lastError = null;
  INDEX_STATE.scannedDocuments = 0;
  INDEX_STATE.scannedBytes = 0;
  INDEX_STATE.skippedDocuments = 0;
  INDEX_STATE.indexErrors = 0;
}

export default class DocsSearchController {
  async search(req, res) {
    const startedAt = Date.now();
    const rawQuery = clean(requestInput(req, 'q'));
    const maximum = docsConfig.search.maxQueryLength;

    if (rawQuery.length > maximum) {
      return res.status(400).json({
        ok: false,
        message: `Search query may not exceed ${maximum} characters.`,
        data: [],
      });
    }

    const limit = clampInteger(
      requestInput(req, 'limit'),
      docsConfig.search.defaultLimit,
      1,
      docsConfig.search.maxLimit,
    );

    if (rawQuery.length < 2) {
      return res
        .cacheControl('no-store')
        .header('X-Content-Type-Options', 'nosniff')
        .json({
          ok: true,
          data: [],
          meta: { query: rawQuery, limit, minimumQueryLength: 2 },
        });
    }

    req?.throwIfAborted?.();
    const entries = await getIndex();
    req?.throwIfAborted?.();
    const data = await searchDocumentationIndexAsync(entries, rawQuery, limit, {
      batchSize: docsConfig.search.cooperativeBatchSize,
      throwIfAborted: () => req?.throwIfAborted?.(),
    });

    const maxAge = docsConfig.search.responseMaxAgeSeconds;
    const stale = docsConfig.search.staleWhileRevalidateSeconds;
    const cacheControl = maxAge > 0
      ? `public, max-age=${maxAge}${stale > 0 ? `, stale-while-revalidate=${stale}` : ''}`
      : 'no-store';

    return res
      .cacheControl(cacheControl)
      .vary('Accept')
      .header('X-Content-Type-Options', 'nosniff')
      .header('X-RawNode-Docs-Search', INDEX_STATE.lastError ? 'degraded' : 'ready')
      .json({
        ok: true,
        data,
        meta: {
          query: rawQuery,
          limit,
          returned: data.length,
          indexed: entries.length,
          scannedDocuments: INDEX_STATE.scannedDocuments,
          skippedDocuments: INDEX_STATE.skippedDocuments,
          indexErrors: INDEX_STATE.indexErrors,
          indexAgeMs: Math.max(0, Date.now() - INDEX_STATE.builtAt),
          tookMs: Date.now() - startedAt,
          degraded: !!INDEX_STATE.lastError,
        },
      });
  }
}
