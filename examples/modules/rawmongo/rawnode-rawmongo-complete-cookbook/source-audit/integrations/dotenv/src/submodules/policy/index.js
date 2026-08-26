"use strict";

import { stat } from "node:fs/promises";
import { classifyKey, mask } from "../redact/index.js";

const TRUE = new Set(["1", "true", "yes", "y", "on", "enabled"]);
const DEFAULT_PLACEHOLDERS = new Set([
  "",
  "change_me",
  "changeme",
  "raw_secret_key_change_me",
  "default_secret",
  "secret",
  "password",
  "test",
  "development",
]);

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function envName(options = {}) {
  return String(options.env || process.env.APP_ENV || process.env.NODE_ENV || "development").trim().toLowerCase();
}

function isProduction(options = {}) {
  const env = envName(options);
  return options.production === true || env === "production" || env === "prod";
}

function schemaSpec(schema) {
  if (!schema || !isPlainObject(schema)) return {};
  return isPlainObject(schema.rules) ? schema.rules : schema;
}

function ruleIsRequired(rule, map) {
  if (!rule || !isPlainObject(rule)) return false;
  if (rule.required === true) return true;

  const cond = rule.requiredIf;
  if (!cond) return false;

  if (typeof cond === "function") return cond(map) === true;
  if (typeof cond === "string") {
    const [key, expected] = cond.split("=");
    if (!key) return false;
    if (expected === undefined) return !!map[key];
    return String(map[key]) === expected;
  }

  if (isPlainObject(cond)) {
    return Object.entries(cond).every(([key, expected]) => String(map[key]) === String(expected));
  }

  return false;
}

function looksPlaceholder(value) {
  const normalized = String(value ?? "").trim().toLowerCase();
  return DEFAULT_PLACEHOLDERS.has(normalized);
}

function addDiagnostic(list, level, code, message, meta = {}) {
  list.push({ level, code, message, ...meta });
}

async function checkFilePermissions(files, diagnostics, options = {}) {
  if (!Array.isArray(files) || files.length === 0) return;
  const prod = isProduction(options);
  const explicitlySecret = new Set((options.secretFiles || []).map((file) => String(file)));

  for (const file of files) {
    if (!file || String(file).startsWith(":")) continue;
    try {
      const filePath = String(file);
      const s = await stat(filePath);
      const mode = s.mode & 0o777;
      const secretFile = explicitlySecret.has(filePath)
        || /(?:^|[._-])secrets?(?:[._-]|$)/i.test(filePath)
        || filePath.endsWith(".enc");

      // Shared, version-controlled fragments may be 0644, but no dotenv file
      // may be group/world writable. Secret material must additionally be
      // unreadable by group/others (0600 is the recommended mode).
      const unsafeMask = secretFile ? 0o077 : 0o022;
      if ((mode & unsafeMask) !== 0) {
        addDiagnostic(
          diagnostics,
          prod ? "error" : "warn",
          secretFile ? "DOTENV_SECRET_FILE_PERMISSIONS_OPEN" : "DOTENV_FILE_PERMISSIONS_WRITABLE",
          secretFile
            ? `Secret environment file is accessible by group/others: ${filePath}`
            : `Environment file is writable by group/others: ${filePath}`,
          { path: filePath, mode: `0${mode.toString(8)}`, secretFile }
        );
      }
    } catch {
      // Missing optional files are handled by the source planner.
    }
  }
}

export async function validateEnterprisePolicy(map, options = {}) {
  const diagnostics = [];
  const prod = isProduction(options);
  const spec = schemaSpec(options.schema);

  for (const [key, rule] of Object.entries(spec)) {
    if (!isPlainObject(rule)) continue;
    const value = map[key];

    if (ruleIsRequired(rule, map) && (value === undefined || value === null || value === "")) {
      addDiagnostic(diagnostics, "error", "DOTENV_REQUIRED_MISSING", `Required environment variable is missing: ${key}`, { key });
    }

    if (prod && rule.forbiddenInProduction === true && value !== undefined && value !== "") {
      addDiagnostic(diagnostics, "error", "DOTENV_FORBIDDEN_IN_PRODUCTION", `Variable is forbidden in production: ${key}`, { key });
    }

    if (prod && classifyKey(key, { schema: spec }) === "secret" && looksPlaceholder(value)) {
      addDiagnostic(diagnostics, "error", "DOTENV_SECRET_PLACEHOLDER", `Secret variable appears to use a placeholder value: ${key}`, { key, value: mask(value) });
    }
  }

  if (prod) {
    const debug = map.APP_DEBUG ?? map.DEBUG;
    if (TRUE.has(String(debug || "").trim().toLowerCase())) {
      addDiagnostic(diagnostics, "error", "DOTENV_DEBUG_ENABLED_IN_PRODUCTION", "APP_DEBUG/DEBUG must not be enabled in production.");
    }

    const appKey = map.APP_KEY || map.APPLICATION_KEY;
    if (!appKey || looksPlaceholder(appKey)) {
      addDiagnostic(diagnostics, "error", "DOTENV_APP_KEY_MISSING", "APP_KEY is required and must not be a default placeholder in production.");
    }
  }

  const knownKeys = new Set(Object.keys(spec));
  if (options.warnUnknown === true && knownKeys.size > 0) {
    for (const key of Object.keys(map)) {
      if (!knownKeys.has(key)) {
        addDiagnostic(diagnostics, "warn", "DOTENV_UNKNOWN_KEY", `Variable is not declared in schema: ${key}`, { key });
      }
    }
  }

  if (options.checkFilePermissions !== false) {
    await checkFilePermissions(options.files || options.sourceFiles || [], diagnostics, options);
  }

  return {
    ok: diagnostics.every((item) => item.level !== "error"),
    diagnostics,
    errors: diagnostics.filter((item) => item.level === "error"),
    warnings: diagnostics.filter((item) => item.level === "warn"),
  };
}

export default { validateEnterprisePolicy };
