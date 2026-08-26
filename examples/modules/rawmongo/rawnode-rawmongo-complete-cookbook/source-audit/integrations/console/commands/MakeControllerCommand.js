"use strict";

// src/console/commands/MakeControllerCommand.js

import { Command } from "../Command.js";
import fs from "node:fs/promises";
import path from "node:path";

import {
  resolveAppRoot,
  normalizeName,
  ensureDir,
  assertNotExists,
  parseFlags,
} from "../utils/GeneratorUtils.js";

/* ---------------- helpers ---------------- */

function toPascalCase(input, { prefixIfNumeric = "X" } = {}) {
  const s = String(input ?? "")
    .replace(/\.js$/i, "")
    .replace(/[^a-zA-Z0-9]+/g, " ")
    .trim();

  const parts = s.split(/\s+/).filter(Boolean);
  if (!parts.length) return "";

  let out = parts.map((p) => p.charAt(0).toUpperCase() + p.slice(1)).join("");
  if (/^[0-9]/.test(out)) out = prefixIfNumeric + out;
  return out;
}

function toControllerClassName(input) {
  const base = toPascalCase(input, { prefixIfNumeric: "C" }) || "New";
  return base.endsWith("Controller") ? base : `${base}Controller`;
}

function sanitizeDirSegment(seg) {
  const s = String(seg ?? "").trim();
  if (!s || s === "." || s === "..") return null;
  if (s.includes("..")) return null; // path traversal guard
  const cleaned = s.replace(/[^a-zA-Z0-9_-]+/g, "");
  return cleaned || null;
}

function normalizeSegmentsForCompare(segments = []) {
  const out = [];
  for (const seg of segments) {
    const clean = sanitizeDirSegment(seg);
    if (!clean) continue;
    out.push(clean.toLowerCase());
  }
  return out;
}

function formatDirSegments(segments = [], { pascalFolders = false } = {}) {
  const out = [];
  for (const seg of segments) {
    const clean = sanitizeDirSegment(seg);
    if (!clean) continue;
    out.push(pascalFolders ? toPascalCase(clean, { prefixIfNumeric: "D" }) : clean);
  }
  return out;
}

function toKebab(input) {
  const s = String(input ?? "").replace(/Controller$/, "");
  return s
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .toLowerCase();
}

function ensureLeadingSlash(p) {
  let s = String(p ?? "").trim();
  if (!s) return "/";
  if (!s.startsWith("/")) s = "/" + s;
  s = s.replace(/\/+/g, "/");
  return s;
}

function stripTrailingSlash(p) {
  let s = ensureLeadingSlash(p);
  if (s.length > 1 && s.endsWith("/")) s = s.slice(0, -1);
  return s;
}

function splitForGroup(routePath) {
  const p = stripTrailingSlash(routePath);
  const segs = p.split("/").filter(Boolean);
  if (segs.length <= 1) return { prefix: "", leaf: p };
  const prefix = "/" + segs.slice(0, -1).join("/");
  const leaf = "/" + segs.slice(-1).join("/");
  return { prefix, leaf };
}

function detectRouterIdent(src) {
  // Prefer: export default router
  const m = src.match(/^\s*export\s+default\s+([A-Za-z_$][\w$]*)/m);
  if (m && m[1]) return m[1];

  if (/\brouter\./.test(src)) return "router";
  if (/\bRouter\./.test(src)) return "Router";
  return "router";
}

function renderController({ relPath, importSpec, className, invokable = false, resource = false }) {
  const importLine = importSpec
    ? ` *   import ${className} from ${JSON.stringify(importSpec)}`
    : ` *   import ${className} from '<your-controller-import>'`;

  if (invokable) {
    return `'use strict';

// ${relPath}

/**
 * Invokable HTTP Controller.
 *
 * Router example:
${importLine}
 *   router.get('/your-path', [${className}, '__invoke']);
 */
export default class ${className} {
  constructor(app) {
    this.app = app;
  }

  async __invoke(req, res, next) {
    return res.json({ ok: true, controller: '${className}' });
  }
}
`;
  }

  if (resource) {
    return `'use strict';

// ${relPath}

/**
 * Resource Controller scaffold.
 *
 * Actions:
 *  - index()   GET    /resource
 *  - show()    GET    /resource/:id
 *  - store()   POST   /resource
 *  - update()  PUT    /resource/:id
 *  - destroy() DELETE /resource/:id
 *
 * Router example:
${importLine}
 *   router.get('/resource', [${className}, 'index']);
 */
export default class ${className} {
  constructor(app) {
    this.app = app;
  }

  async index(req, res, next) {
    return res.json({ ok: true, action: 'index' });
  }

  async show(req, res, next) {
    return res.json({ ok: true, action: 'show', id: req?.params?.id ?? null });
  }

  async store(req, res, next) {
    res.status(201);
    return res.json({ ok: true, action: 'store', data: req?.body ?? {} });
  }

  async update(req, res, next) {
    return res.json({ ok: true, action: 'update', id: req?.params?.id ?? null, data: req?.body ?? {} });
  }

  async destroy(req, res, next) {
    return res.json({ ok: true, action: 'destroy', id: req?.params?.id ?? null });
  }
}
`;
  }

  return `'use strict';

// ${relPath}

/**
 * HTTP Controller scaffold.
 *
 * Router example:
${importLine}
 *   router.get('/your-path', [${className}, 'index']);
 */
export default class ${className} {
  constructor(app) {
    this.app = app;
  }

  async index(req, res, next) {
    return res.json({ message: 'Hello from ${className}' });
  }
}
`;
}

function buildRouteLines({ routerVar, basePath, className, invokable, resource }) {
  const lines = [];

  if (resource) {
    const base = basePath;
    lines.push(`${routerVar}.get(${JSON.stringify(base)}, [${className}, 'index']);`);
    lines.push(`${routerVar}.get(${JSON.stringify(base + '/:id')}, [${className}, 'show']);`);
    lines.push(`${routerVar}.post(${JSON.stringify(base)}, [${className}, 'store']);`);
    lines.push(`${routerVar}.put(${JSON.stringify(base + '/:id')}, [${className}, 'update']);`);
    lines.push(`${routerVar}.delete(${JSON.stringify(base + '/:id')}, [${className}, 'destroy']);`);
    return lines;
  }

  if (invokable) {
    lines.push(`${routerVar}.get(${JSON.stringify(basePath)}, [${className}, '__invoke']);`);
    return lines;
  }

  lines.push(`${routerVar}.get(${JSON.stringify(basePath)}, [${className}, 'index']);`);
  return lines;
}

function getIndent(line) {
  const m = String(line ?? "").match(/^\s*/);
  return m ? m[0] : "";
}

function reindentBlock(block, indent = "") {
  const lines = String(block ?? "").split("\n");

  let min = Infinity;
  for (const l of lines) {
    if (!l.trim()) continue;
    const n = (l.match(/^\s*/)?.[0].length) ?? 0;
    if (n < min) min = n;
  }
  if (min === Infinity) min = 0;

  return lines
    .map((l) => {
      if (!l.trim()) return "";
      return indent + l.slice(min);
    })
    .join("\n");
}

function parseMiddlewareList(raw) {
  if (raw === undefined || raw === null || raw === false) return [];
  if (raw === true) return [];
  return String(raw)
    .split(/[,\s]+/g)
    .map((s) => s.trim())
    .filter(Boolean);
}

function renderGroupOptions({ prefix, middleware }) {
  const mw = Array.isArray(middleware) && middleware.length ? middleware : null;
  if (mw) return `{ prefix: ${JSON.stringify(prefix)}, middleware: ${JSON.stringify(mw)} }`;
  return `{ prefix: ${JSON.stringify(prefix)} }`;
}

function computeNestedChain(routePath) {
  const p = stripTrailingSlash(routePath);
  const segs = p.split("/").filter(Boolean);

  if (segs.length <= 1) {
    return { chain: [], leaf: p, segs };
  }

  const groupSegs = segs.slice(0, -1);
  const leaf = "/" + segs.slice(-1).join("/");

  const chain = [];
  for (let i = 0; i < groupSegs.length; i++) {
    const fullPrefix = "/" + groupSegs.slice(0, i + 1).join("/");
    const relPrefix = "/" + groupSegs[i];
    chain.push({
      fullPrefix,
      relPrefix,
      groupMarker: `// @rawnode:group prefix=${fullPrefix}`,
      endMarker: `// @rawnode:endgroup prefix=${fullPrefix}`,
    });
  }

  return { chain, leaf, segs };
}

function buildLeafRoutesBlock({ marker, routerVar, basePath, className, invokable, resource }) {
  const lines = [
    marker,
    ...buildRouteLines({
      routerVar,
      basePath,
      className,
      invokable,
      resource,
    }),
  ];
  return lines.join("\n");
}

function buildNestedBlock({
  routerVarRoot,
  chain,
  leaf,
  marker,
  className,
  invokable,
  resource,
  middleware,
  middlewareScope,
  outerFullPrefix,
}) {
  const lines = [];
  let indentLevel = 0;
  let routerVar = routerVarRoot;

  const outerFull = outerFullPrefix || (chain[0] ? chain[0].fullPrefix : "");

  for (let i = 0; i < chain.length; i++) {
    const entry = chain[i];
    lines.push(`${"  ".repeat(indentLevel)}${entry.groupMarker}`);

    const applyMw =
      Array.isArray(middleware) &&
      middleware.length &&
      middlewareScope !== "none" &&
      (middlewareScope === "all" || (middlewareScope === "outer" && entry.fullPrefix === outerFull));

    const opts = renderGroupOptions({ prefix: entry.relPrefix, middleware: applyMw ? middleware : null });

    lines.push(`${"  ".repeat(indentLevel)}${routerVar}.group(${opts}, (router) => {`);
    indentLevel++;
    routerVar = "router";
  }

  const leafLines = buildLeafRoutesBlock({
    marker,
    routerVar,
    basePath: leaf,
    className,
    invokable,
    resource,
  }).split("\n");

  for (const l of leafLines) {
    lines.push(`${"  ".repeat(indentLevel)}${l}`);
  }

  for (let i = chain.length - 1; i >= 0; i--) {
    const entry = chain[i];
    lines.push(`${"  ".repeat(indentLevel)}${entry.endMarker}`);
    indentLevel--;
    lines.push(`${"  ".repeat(indentLevel)}});`);
  }

  return lines.join("\n");
}

function findGeneratedGroupEndIndex(lines, groupMarker, endMarker) {
  const startIdx = lines.findIndex((l) => l.includes(groupMarker));
  if (startIdx === -1) return -1;

  for (let i = startIdx; i < lines.length; i++) {
    if (lines[i].includes(endMarker)) return i;
  }
  return -1;
}

function escapeRegExp(str) {
  return String(str ?? "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Best-effort detection of:
 *   router.group({ prefix: "/admin" }, (r) => { ... })
 *
 * Works across multi-line option objects.
 *
 * Intentionally conservative: matches ONLY literal string prefixes.
 */
function lineHasGroupPrefix(src, _routerVar, prefix) {
  const s = String(src ?? "");
  if (!s.includes(".group")) return false;

  const p = String(prefix ?? "");
  if (!p) return false;

  // Match: prefix: "/admin"  (quotes can be ', ", or `)
  const re = new RegExp("\\bprefix\\s*:\\s*(['\"`])" + escapeRegExp(p) + "\\1", "m");
  return re.test(s);
}

function extractGroupCallbackVar(src) {
  // Supports:
  //   , (router) => {
  //   , router => {
  // even when broken across multiple lines (because \s includes newlines)
  const m = String(src).match(/,\s*(?:\(\s*([A-Za-z_$][\w$]*)\s*\)|([A-Za-z_$][\w$]*))\s*=>/);
  return m ? (m[1] || m[2] || "router") : "router";
}

/**
 * Determines whether a given line index is likely the start of a group call for routerVar.
 * Supports both:
 *   router.group(...)
 * and:
 *   router
 *     .group(...)
 *
 * (Still conservative to avoid patching the wrong object.)
 */
function isGroupCallStartLine(lines, i, routerVar) {
  const line = String(lines[i] ?? "");
  if (!line) return false;

  // Common style: router.group(...)
  if (line.includes(`${routerVar}.group`)) return true;

  // Chained style:
  //   router
  //     .group(...)
  if (line.includes(".group")) {
    for (let j = i - 1; j >= 0 && j >= i - 3; j--) {
      const prev = String(lines[j] ?? "").trim();
      if (!prev) continue;
      if (prev === routerVar || prev === `return ${routerVar}`) return true;
      break;
    }
  }

  return false;
}


function findArrowOpenBrace(lines, startLine, maxLookahead = 12) {
  const max = Math.min(lines.length, startLine + maxLookahead);
  for (let i = startLine; i < max; i++) {
    const line = String(lines[i] ?? "");
    const arrowPos = line.indexOf("=>");
    if (arrowPos === -1) continue;

    const bracePos = line.indexOf("{", arrowPos);
    if (bracePos !== -1) return { line: i, col: bracePos };

    // brace may be on a later line
    for (let j = i + 1; j < max; j++) {
      const l2 = String(lines[j] ?? "");
      const b2 = l2.indexOf("{");
      if (b2 !== -1) return { line: j, col: b2 };
    }

    return null;
  }
  return null;
}

function scanToMatchingBrace(lines, startLine, startCol) {
  let depth = 0;
  let inSingle = false;
  let inDouble = false;
  let inTemplate = false;
  let inBlockComment = false;

  for (let i = startLine; i < lines.length; i++) {
    const line = String(lines[i] ?? "");
    for (let j = i === startLine ? startCol : 0; j < line.length; j++) {
      const ch = line[j];
      const next = line[j + 1];

      if (inBlockComment) {
        if (ch === "*" && next === "/") {
          inBlockComment = false;
          j++;
        }
        continue;
      }

      if (inSingle) {
        if (ch === "\\") {
          j++;
          continue;
        }
        if (ch === "'") inSingle = false;
        continue;
      }

      if (inDouble) {
        if (ch === "\\") {
          j++;
          continue;
        }
        if (ch === '"') inDouble = false;
        continue;
      }

      if (inTemplate) {
        if (ch === "\\") {
          j++;
          continue;
        }
        if (ch === "`") inTemplate = false;
        continue;
      }

      // comments
      if (ch === "/" && next === "*") {
        inBlockComment = true;
        j++;
        continue;
      }
      if (ch === "/" && next === "/") {
        break; // rest of line is comment
      }

      // strings
      if (ch === "'") {
        inSingle = true;
        continue;
      }
      if (ch === '"') {
        inDouble = true;
        continue;
      }
      if (ch === "`") {
        inTemplate = true;
        continue;
      }

      if (ch === "{") depth++;
      if (ch === "}") {
        depth--;
        if (depth === 0) return { line: i, col: j };
      }
    }
  }

  return null;
}

function findExistingGroupCallRange(lines, { start = 0, end = lines.length - 1, routerVar, prefix }) {
  const p = String(prefix ?? "");
  if (!p) return null;

  const lo = Math.max(0, start);
  const hi = Math.min(lines.length - 1, end);

  for (let i = lo; i <= hi; i++) {
    if (!isGroupCallStartLine(lines, i, routerVar)) continue;

    // Look ahead more, since options objects + callback formatting can span many lines
    const open = findArrowOpenBrace(lines, i, 64);
    if (!open) continue;

    // Build a "signature" from group call start to callback body open brace
    const signature = lines.slice(i, open.line + 1).join("\n");

    // Must match the literal prefix inside the group options
    if (!lineHasGroupPrefix(signature, routerVar, p)) continue;

    const callbackVar = extractGroupCallbackVar(signature);

    const close = scanToMatchingBrace(lines, open.line, open.col);
    if (!close) continue;

    // If it's a one-liner like: (r) => {} , don't risk patching
    if (close.line === open.line) continue;

    return {
      startLine: i,
      callbackVar,
      bodyOpenLine: open.line,
      bodyCloseLine: close.line,
    };
  }

  return null;
}


function buildRoutePatch({
  routerIdent,
  routePath,
  className,
  importSpec,
  invokable,
  resource,
  mode,
  middleware,
  middlewareScope,
}) {
  const importLine = `import ${className} from ${JSON.stringify(importSpec)};`;
  const marker = `// @rawnode:controller ${importSpec} path=${routePath}`;

  const mw = Array.isArray(middleware) ? middleware : [];
  const mwScope = middlewareScope === "all" || middlewareScope === "none" ? middlewareScope : "outer";

  // Normalize mode
  let resolvedMode = mode;
  if (resolvedMode !== "flat" && resolvedMode !== "group" && resolvedMode !== "nested") resolvedMode = null;
  if (resolvedMode == null) {
    const segs = stripTrailingSlash(routePath).split("/").filter(Boolean);
    resolvedMode = segs.length <= 1 ? "flat" : "group";
  }

  if (resolvedMode === "nested") {
    const { chain, leaf } = computeNestedChain(routePath);

    // If nothing to group, fall back to flat
    if (!chain.length) {
      resolvedMode = "flat";
    } else {
      const block = buildNestedBlock({
        routerVarRoot: routerIdent,
        chain,
        leaf,
        marker,
        className,
        invokable,
        resource,
        middleware: mw,
        middlewareScope: mwScope,
        outerFullPrefix: chain[0]?.fullPrefix || "",
      });

      return {
        mode: "nested",
        routerIdent,
        importLine,
        marker,
        className,
        invokable,
        resource,
        chain,
        leaf,
        middleware: mw,
        middlewareScope: mwScope,
        block,
      };
    }
  }

  if (resolvedMode === "group") {
    const { prefix, leaf } = splitForGroup(routePath);
    if (!prefix) {
      resolvedMode = "flat";
    } else {
      const groupMarker = `// @rawnode:group prefix=${prefix}`;
      const endMarker = `// @rawnode:endgroup prefix=${prefix}`;

      const applyMw = mw.length && mwScope !== "none"; // only one group, so "outer"/"all" is the same
      const opts = renderGroupOptions({ prefix, middleware: applyMw ? mw : null });

      // Unindented insertion block (we'll reindent on insert)
      const insertBlock = buildLeafRoutesBlock({
        marker,
        routerVar: "router",
        basePath: leaf,
        className,
        invokable,
        resource,
      });

      const insertIndented = reindentBlock(insertBlock, "  ").split("\n");

      const blockLines = [
        groupMarker,
        `${routerIdent}.group(${opts}, (router) => {`,
        ...insertIndented,
        `  ${endMarker}`,
        `});`,
      ];

      return {
        mode: "group",
        routerIdent,
        importLine,
        marker,
        className,
        invokable,
        resource,
        groupMarker,
        endMarker,
        groupPrefix: prefix,
        groupLeaf: leaf,
        insertBlock,
        block: blockLines.join("\n"),
      };
    }
  }

  // Flat
  const flatLines = [
    marker,
    ...buildRouteLines({
      routerVar: routerIdent,
      basePath: routePath,
      className,
      invokable,
      resource,
    }),
  ];

  return {
    mode: "flat",
    routerIdent,
    importLine,
    marker,
    className,
    invokable,
    resource,
    block: flatLines.join("\n"),
  };
}



async function tryPatchRoutesFile({
  routesFileAbs,
  importLine,
  marker,
  mode,
  block,
  groupMarker,
  endMarker,
  insertBlock,
  force = false,
}) {
  let src;
  try {
    src = await fs.readFile(routesFileAbs, "utf8");
  } catch (e) {
    if (e?.code === "ENOENT") return { ok: false, reason: "routes file not found" };
    throw e;
  }

  if (!force && src.includes(marker)) {
    return { ok: false, reason: "route already present (marker found)" };
  }

  let out = src;

  // Insert import (best-effort; keep near other imports)
  if (!out.includes(importLine)) {
    const lines = out.split(/\r?\n/);
    let lastImport = -1;
    for (let i = 0; i < lines.length; i++) {
      if (/^\s*import\s/.test(lines[i])) lastImport = i;
    }

    const insertAt = lastImport >= 0 ? lastImport + 1 : 0;
    lines.splice(insertAt, 0, importLine);

    // ensure a blank line after imports section (style)
    if (insertAt === 0 && lines[1] !== "") lines.splice(1, 0, "");

    out = lines.join("\n");
  }

  // Insert route(s)
  const lines = out.split(/\r?\n/);

  if (mode === "group" && groupMarker && endMarker && insertBlock) {
    const hasGroupStart = lines.some((l) => l.includes(groupMarker));
    const endIdx = lines.findIndex((l) => l.includes(endMarker));

    if (hasGroupStart && endIdx !== -1) {
      // Insert inside existing generated group, before end marker
      const insertLines = insertBlock.split("\n");

      // Keep a blank line before insertion if previous line isn't blank
      if (endIdx > 0 && lines[endIdx - 1] !== "") {
        lines.splice(endIdx, 0, "");
      }

      lines.splice(endIdx, 0, ...insertLines, "");
      out = lines.join("\n").replace(/\n{3,}/g, "\n\n");

      await fs.writeFile(routesFileAbs, out, "utf8");
      return { ok: true, reason: "patched (inserted into existing group)" };
    }

    // Group doesn't exist (or missing end marker) => insert whole group block
    // (fallthrough to generic insert below)
  }

  if (!out.includes(marker)) {
    const blockLines = block.split("\n");

    // Insert before export default if possible, else append
    let exportIdx = lines.findIndex((l) => /^\s*export\s+default\b/.test(l));

    if (exportIdx === -1) {
      if (lines.length && lines[lines.length - 1] !== "") lines.push("");
      lines.push(...blockLines, "");
    } else {
      if (exportIdx > 0 && lines[exportIdx - 1] !== "") {
        lines.splice(exportIdx, 0, "");
        exportIdx++;
      }
      lines.splice(exportIdx, 0, ...blockLines, "");
    }

    out = lines.join("\n").replace(/\n{3,}/g, "\n\n");
  }

  await fs.writeFile(routesFileAbs, out, "utf8");
  return { ok: true, reason: "patched" };
}

function parseRoutesOptions(flags) {
  // --routes / --routes=api / --routes=group:api / --routes=nested:api / --routes=flat
  const raw = flags.routes ?? flags["--routes"] ?? flags.route ?? flags["--route"] ?? null;
  const enabled = !!raw;

  let target = "web";
  let mode = null; // null = auto; "flat" | "group" | "nested"

  if (flags.api || flags["--api"]) target = "api";

  if (typeof raw === "string" && raw.trim()) {
    const tokens = raw
      .split(/[,:]/)
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean);

    for (const t of tokens) {
      if (t === "api" || t === "web") target = t;

      if (t === "group" || t === "grouped") mode = "group";
      if (t === "flat") mode = "flat";

      if (t === "nested" || t === "nest" || t === "deep") mode = "nested";
    }
  }

  // Explicit override flags (take precedence)
  if (flags.group || flags["--group"] || flags["routes-group"] || flags["--routes-group"]) mode = "group";
  if (flags.flat || flags["--flat"] || flags["routes-flat"] || flags["--routes-flat"]) mode = "flat";
  if (
    flags.nested ||
    flags["--nested"] ||
    flags["routes-nested"] ||
    flags["--routes-nested"] ||
    flags["routes-deep"] ||
    flags["--routes-deep"]
  ) {
    mode = "nested";
  }

  return { enabled, target, mode };
}


export class MakeControllerCommand extends Command {
  constructor(app) {
    super(app);
    this.signature = "make:controller {name}";
    this.description = "Create a new controller class";
  }

  async handle() {
    const name = this.argument("name");
    if (!name) return this.error("Controller name is required. Example: make:controller ServersController");

    const argv = process.argv.slice(2);
    const flags = parseFlags(argv);

    const force = !!(flags.force || flags["--force"] || flags.f || flags["-f"]);
    const invokable = !!(flags.invokable || flags["--invokable"] || flags.i || flags["-i"]);
    const resource = !!(flags.resource || flags["--resource"]);

    const pascalFolders = !!(flags["pascal-folders"] || flags["--pascal-folders"] || flags.pascal);

    const domainRaw = flags.domain ?? flags["--domain"] ?? null;

    // Domain architecture (DDD)
    const domainRootRaw = flags["domain-root"] ?? flags["--domain-root"] ?? null;
    const domainsMode = !!(flags.domains || flags["--domains"] || String(domainRootRaw || "").toLowerCase() === "domains");

    const routesOpt = parseRoutesOptions(flags);
    const routePathOverride = flags.path ?? flags["--path"] ?? null;

    // Normalize name parts
    const normalized = normalizeName(name);
    const parts = normalized.split("/").filter(Boolean);

    const rawBase = parts.pop();
    if (!rawBase) return this.error("Invalid controller name.");

    const className = toControllerClassName(rawBase);

    // Domain + nested dirs
    let userDirRaw = parts;

    // Determine domain parts
    let domainRawParts = domainRaw ? normalizeName(domainRaw).split("/").filter(Boolean) : [];

    // In domains mode, allow `make:controller Admin/ServersController --domains`
    // to infer domain from the first path segment when --domain is not given.
    if (domainsMode && domainRawParts.length === 0) {
      if (userDirRaw.length) {
        domainRawParts = [userDirRaw.shift()];
      } else {
        return this.error("--domains mode requires a domain: use --domain=Admin or name like Admin/ServersController");
      }
    }

    // De-dupe domain if name already starts with it (case-insensitive, sanitized)
    const domainCmp = normalizeSegmentsForCompare(domainRawParts);
    const userCmp = normalizeSegmentsForCompare(userDirRaw);

    if (domainCmp.length && userCmp.length >= domainCmp.length) {
      const isPrefix = domainCmp.every((d, i) => userCmp[i] === d);
      if (isPrefix) userDirRaw = userDirRaw.slice(domainCmp.length);
    }

    const domainParts = formatDirSegments(domainRawParts, { pascalFolders });
    const userDirParts = formatDirSegments(userDirRaw, { pascalFolders });

    if (domainsMode && domainParts.length === 0) {
      return this.error(
        "Invalid domain for --domains mode. Use something like --domain=Admin or name like Admin/ServersController"
      );
    }

    const appRoot = String(resolveAppRoot(this.app) || process.cwd());

    const controllersRoot = domainsMode
      ? path.join(appRoot, "app", "Domains", ...domainParts, "Http", "Controllers")
      : path.join(appRoot, "app", "Http", "Controllers");

    const outDir = domainsMode
      ? path.join(controllersRoot, ...userDirParts)
      : path.join(controllersRoot, ...domainParts, ...userDirParts);

    const filePath = path.join(outDir, `${className}.js`);

    // Safety: refuse to write outside controllers root
    const resolvedControllersRoot = path.resolve(controllersRoot) + path.sep;
    const resolvedFilePath = path.resolve(filePath);
    if (!resolvedFilePath.startsWith(resolvedControllersRoot)) {
      throw new Error("Refusing to write controller outside Controllers root (invalid name/domain)");
    }

    await ensureDir(filePath);

    if (!force) {
      try {
        await assertNotExists(filePath, `Controller [${className}]`);
      } catch (e) {
        this.error(e.message);
        return;
      }
    }

    const relPath = path.relative(appRoot, filePath).replace(/\\/g, "/");
    const importPath = path.relative(controllersRoot, filePath).replace(/\\/g, "/");

    const importSpec = domainsMode
      ? `#app/Domains/${domainParts.join("/")}/Http/Controllers/${importPath}`
      : `#controllers/${importPath}`;

    const code = renderController({
      relPath,
      importSpec,
      className,
      invokable,
      resource,
    });

    await fs.writeFile(filePath, code, "utf8");
    this.success(`Controller created: ${relPath}`);

    // Optional: patch routes
    if (routesOpt.enabled) {
      const routesFileAbs = path.join(appRoot, "routes", routesOpt.target === "api" ? "api.js" : "web.js");

      // Default route path: /<domain>/<subdir>/<resource>
      const routeSegs = [...domainParts, ...userDirParts, className.replace(/Controller$/, "")]
        .map(toKebab)
        .filter(Boolean);

      const routePath = ensureLeadingSlash(routePathOverride || routeSegs.join("/"));

      // Auto group when path has a prefix (unless explicitly forced flat)
            // Determine mode:
      //  - flat   => router.get('/a/b', ...)
      //  - group  => router.group({prefix:'/a'}, () => router.get('/b', ...))
      //  - nested => router.group({prefix:'/a'}, () => router.group({prefix:'/b'}, () => router.get('/c', ...)))
      let mode = routesOpt.mode; // null = auto
      if (mode == null) {
        const segs = stripTrailingSlash(routePath).split("/").filter(Boolean);
        mode = segs.length <= 1 ? "flat" : "group";
      }

      // Optional: middleware for GENERATED groups only (won’t touch existing manual groups)
      const middleware = parseMiddlewareList(
        flags.middleware ?? flags["--middleware"] ?? flags.mw ?? flags["--mw"] ?? null
      );

      let middlewareScope = String(
        flags["middleware-scope"] ??
          flags["--middleware-scope"] ??
          flags["mw-scope"] ??
          flags["--mw-scope"] ??
          "outer"
      )
        .trim()
        .toLowerCase();
      if (middlewareScope !== "outer" && middlewareScope !== "all" && middlewareScope !== "none") {
        middlewareScope = "outer";
      }

      // Best-effort re-use of non-generated groups (disable with --no-reuse-groups)
      const reuseGroups = !(
        flags["no-reuse-groups"] ||
        flags["--no-reuse-groups"] ||
        flags["no-reuse"] ||
        flags["--no-reuse"]
      );

      // Ensure routes/ folder exists
      await ensureDir(routesFileAbs);

      let src = "";
      try {
        src = await fs.readFile(routesFileAbs, "utf8");
      } catch (e) {
        if (e?.code !== "ENOENT") throw e;
      }

      const routerIdent = src ? detectRouterIdent(src) : "router";

      // Keep routes aligned with controller generation: invokable wins over resource
      const resourceRoutes = invokable ? false : resource;

      const routePatch = buildRoutePatch({
        routerIdent,
        routePath,
        className,
        importSpec,
        invokable,
        resource: resourceRoutes,
        mode,
        middleware,
        middlewareScope,
      });

      if (!src) {
        this.warning(`Routes file not found: ${path.relative(appRoot, routesFileAbs).replace(/\\/g, "/")}`);
        this.info("Add this manually:");
        this.info(routePatch.importLine);
        this.info(routePatch.block);
        return;
      }

      const res = await tryPatchRoutesFile({
        routesFileAbs,
        routePatch,
        force,
        reuseGroups,
      });

      const modeLabel =
        routePatch.mode === "group" ? ", grouped" : routePatch.mode === "nested" ? ", nested" : "";

      if (res.ok) {
        this.info(
          `Routes patched (${routesOpt.target}${modeLabel}): ${path.relative(appRoot, routesFileAbs).replace(/\\/g, "/")}`
        );
      } else {
        this.info(`Routes not auto-patched: ${res.reason}`);
        this.info("Add this manually:");
        this.info(routePatch.importLine);
        this.info(routePatch.block);
      }

     
    }
  }
}
