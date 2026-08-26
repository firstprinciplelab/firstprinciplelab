
'use strict';

// resources/assets/js/reactive/core/ViewLoader.js
import { Compiler } from "../compiler/Compiler.js";
import { Parser } from "../parser/Parser.js";
import { Lexer } from "../parser/Lexer.js";

// Cache for compiled views
const viewCache = new Map();


// Canonicalize view names so dot-notation maps to nested directories (Laravel-like).
// Examples:
//   "chat.user"                   -> "chat/user"
//   "layouts.app"                 -> "layouts/app"
//   "components.chat.user-chat"   -> "components/chat/user-chat"
//   "chat%2Fuser"                 -> "chat/user"   (legacy safety)
//
// Also prevents path traversal (..).
const __RN_VIEW_NAME_ALLOWED = /^[A-Za-z0-9_\-./]+$/;

// Strip common template extensions if someone includes them by accident.
const __RN_VIEW_EXTS = [
    ".rnv.php",
    ".blade.php",
    ".rp.php",
    ".rnv",
    ".rn",
    ".php",
];

/**
 * Normalize any user-provided view key into a canonical nested path.
 * This is intentionally conservative and traversal-safe.
 */
export function normalizeViewName(input) {
    let name = String(input ?? "").trim();
    if (!name) return "";

    // If someone passes legacy encoded names (chat%2Fuser), decode first.
    if (/%[0-9A-Fa-f]{2}/.test(name)) {
        try { name = decodeURIComponent(name); } catch {}
    }

    // Windows slashes -> forward slashes
    name = name.replace(/\\/g, "/");

    // Strip known extensions (case-insensitive)
    const lower = name.toLowerCase();
    for (const ext of __RN_VIEW_EXTS) {
        if (lower.endsWith(ext)) {
            name = name.slice(0, -ext.length);
            break;
        }
    }

    // Dot-notation -> nested dirs (do this even if there are already slashes)
    name = name.replace(/\./g, "/");

    // Collapse repeated slashes
    name = name.replace(/\/+/g, "/");

    // Trim leading/trailing slash
    name = name.replace(/^\//, "").replace(/\/$/, "");

    // Remove "." segments and resolve ".." segments safely
    const parts = [];
    for (const seg of name.split("/")) {
        if (!seg || seg === ".") continue;
        if (seg === "..") { parts.pop(); continue; }
        parts.push(seg);
    }
    name = parts.join("/");

    if (!name) return "";

    // Safety: only allow conservative path chars
    if (!__RN_VIEW_NAME_ALLOWED.test(name)) {
        throw new Error(`Invalid view name '${input}'`);
    }

    return name;
}




/**
 * Loads a view, normalizing the difference between AOT (Thunk) and JIT (Direct) functions.
 */


export async function loadView(name) {
  const canonicalName = normalizeViewName(name);

  if (viewCache.has(canonicalName)) return viewCache.get(canonicalName);

  const g = globalThis;
  const devEnabled = !!g.$raw?.dev?.enabled;

  // -------------------------------------------------------------
  // (A) AOT path (production): import precompiled view modules
  // -------------------------------------------------------------
  // Set by app.js (or server): window.__RAWNODE_VIEW_BASE__ = "/build/<id>/views"
  // Disable explicitly with: window.__RAWNODE_VIEW_AOT__ = false
  const aotEnabled = g.__RAWNODE_VIEW_AOT__ !== false;
  const viewBase = typeof g.__RAWNODE_VIEW_BASE__ === "string" ? g.__RAWNODE_VIEW_BASE__ : "";

  if (aotEnabled && viewBase) {
    const buildId = g.__RAWNODE_BUILD_ID__ || g.$raw?.build?.id || "";
    const v = buildId ? `?v=${encodeURIComponent(buildId)}` : "";

    const candidates = [
      `${viewBase}/${canonicalName}.js${v}`,
      `${viewBase}/${canonicalName}.mjs${v}`,
    ];

    for (const url of candidates) {
      try {
        const mod = await import(url);
        const fn = mod?.render || mod?.default;
        if (typeof fn === "function") {
          viewCache.set(canonicalName, fn);
          return fn;
        }
      } catch {
        // ignore and fall back to JIT
      }
    }
  }

  // -------------------------------------------------------------
  // (B) JIT path (dev fallback): fetch template + compile in browser
  // -------------------------------------------------------------
  const viewExtensions = [".rnv", ".blade.rnv", ".blade.php", ".html"];

  let source = null;
  for (const ext of viewExtensions) {
    try {
      const res = await fetch(`/resources/views/${canonicalName}${ext}`);
      if (!res.ok) continue;
      source = await res.text();
      break;
    } catch {}
  }

  if (!source) throw new Error(`[ViewLoader] View '${canonicalName}' not found.`);

  // Parse → AST → compile to JS module code
  const lexer = new Lexer(source);
  const tokens = lexer.tokenize();
  const parser = new Parser(tokens);
  const ast = parser.parse();

  const compiler = new Compiler(ast);
  let jsCode = compiler.compile();

  // Convert ESM export to a callable function in this scope
  jsCode = jsCode.replace("export function render", "function render");

  const moduleFn = new Function(`${jsCode}; return render;`);
  const viewFn = moduleFn();

  if (devEnabled) console.log(`[ViewLoader] Compiled JIT view: ${canonicalName}`);

  viewCache.set(canonicalName, viewFn);
  return viewFn;
}
