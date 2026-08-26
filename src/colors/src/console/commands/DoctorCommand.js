'use strict';

import { access, readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { spawn } from 'node:child_process';
import os from 'node:os';

const IMPORT_RE = /(?:import\s+(?:[^'";]+?\s+from\s+)?|export\s+[^'";]+?\s+from\s+|import\s*\()\s*['"]([^'"]+)['"]/g;
const RISK_PATTERNS = Object.freeze([
  ['process_exit', /\bprocess\.exit\s*\(/g],
  ['process_signal_listener', /\bprocess\.(?:on|once|addListener)\s*\(\s*['"]SIG[A-Z]+['"]/g],
  ['interval', /\bsetInterval\s*\(/g],
  ['direct_terminal_write', /\bprocess\.(?:stdout|stderr)\.write\s*\(/g],
  ['console_clear', /\bconsole\.clear\s*\(/g],
]);

async function walk(root, output = []) {
  let entries;
  try { entries = await readdir(root, { withFileTypes: true }); } catch { return output; }
  for (const entry of entries) {
    if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === '.baseline') continue;
    const absolute = path.join(root, entry.name);
    if (entry.isDirectory()) await walk(absolute, output);
    else if (entry.isFile() && /\.js$/i.test(entry.name)) output.push(absolute);
  }
  return output;
}

function syntaxCheck(file, timeoutMs = 15_000) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ['--check', file], {
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    let stderr = '';
    let settled = false;
    const done = (value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(value);
    };
    const timer = setTimeout(() => {
      try { child.kill('SIGKILL'); } catch {}
      done(`node --check timed out after ${timeoutMs}ms`);
    }, timeoutMs);
    timer.unref?.();
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.on('error', (error) => done(error?.message || String(error)));
    child.on('close', (code) => done(code === 0 ? null : (stderr.trim() || `node --check exited ${code}`)));
  });
}

async function inspectFile(file) {
  const source = await readFile(file, 'utf8');
  const imports = [];
  let match;
  IMPORT_RE.lastIndex = 0;
  while ((match = IMPORT_RE.exec(source))) {
    const specifier = match[1];
    if (!specifier.startsWith('.')) continue;
    const resolved = path.resolve(path.dirname(file), specifier);
    const candidates = path.extname(resolved)
      ? [resolved]
      : [resolved, `${resolved}.js`, path.join(resolved, 'index.js')];
    let found = false;
    for (const candidate of candidates) {
      try { await access(candidate); found = true; break; } catch {}
    }
    if (!found) imports.push(specifier);
  }

  const risks = Object.create(null);
  for (const [name, pattern] of RISK_PATTERNS) {
    pattern.lastIndex = 0;
    let count = 0;
    while (pattern.exec(source)) count++;
    if (count) risks[name] = count;
  }

  return { imports, risks };
}

async function runBounded(items, concurrency, callback) {
  let cursor = 0;
  const results = new Array(items.length);
  await Promise.all(Array.from({ length: Math.max(1, concurrency) }, async () => {
    while (true) {
      const index = cursor++;
      if (index >= items.length) return;
      results[index] = await callback(items[index], index);
    }
  }));
  return results;
}

function addRisk(target, relative, riskMap) {
  const legacy = relative.startsWith(`src${path.sep}submodules${path.sep}`);
  const bucket = legacy ? target.legacy : target.managed;
  for (const [kind, count] of Object.entries(riskMap)) {
    bucket.totals[kind] = (bucket.totals[kind] || 0) + count;
    if (bucket.examples.length < 32) bucket.examples.push({ file: relative, kind, count });
  }
}

export class DoctorCommand {
  constructor(colors, options = {}) {
    this.colors = colors;
    this.root = options.root || process.cwd();
  }

  async handle(options = {}) {
    const report = this.colors.doctor();
    const source = {
      checked: 0,
      syntaxChecked: 0,
      syntaxFailures: [],
      unresolvedRelativeImports: [],
      publicEntrypoints: [],
      risks: {
        legacy: { totals: {}, examples: [] },
        managed: { totals: {}, examples: [] },
      },
    };

    if (options.imports === true || options.syntax === true) {
      const files = await walk(this.root);
      source.checked = files.length;
      const concurrency = Math.max(4, Math.min(16, os.availableParallelism?.() || os.cpus().length || 4));
      const checks = await runBounded(files, concurrency, async (file) => {
        const inspection = await inspectFile(file);
        const syntax = options.syntax === true ? await syntaxCheck(file) : null;
        return { file, syntax, ...inspection };
      });

      if (options.syntax === true) source.syntaxChecked = files.length;
      for (const result of checks) {
        const relative = path.relative(this.root, result.file);
        if (result.syntax) source.syntaxFailures.push({ file: relative, error: result.syntax });
        for (const specifier of result.imports) {
          source.unresolvedRelativeImports.push({ file: relative, specifier });
        }
        addRisk(source.risks, relative, result.risks);
      }

      const publicFiles = [
        'index.js',
        'src/foundation/index.js',
        'src/terminal/index.js',
        'src/components/index.js',
        'src/renderers/index.js',
        'src/themes/index.js',
        'src/plugins/index.js',
        'src/observability/index.js',
        'src/security/index.js',
        'src/data-sources/index.js',
        'src/testing/index.js',
        'src/integrations/index.js',
        'config/colors.js',
      ];
      const nonce = Date.now();
      for (const relative of publicFiles) {
        try {
          const module = await import(`${pathToFileURL(path.join(this.root, relative)).href}?doctor=${nonce}`);
          source.publicEntrypoints.push({ file: relative, ok: true, exports: Object.keys(module).length });
        } catch (error) {
          source.publicEntrypoints.push({ file: relative, ok: false, error: error?.message || String(error) });
        }
      }
    }

    const sourceOk = source.syntaxFailures.length === 0
      && source.unresolvedRelativeImports.length === 0
      && source.publicEntrypoints.every((entry) => entry.ok !== false);

    return {
      ...report,
      ok: report.ok && sourceOk,
      source,
      process: {
        node: process.version,
        platform: process.platform,
        arch: process.arch,
        pid: process.pid,
      },
    };
  }
}

export default DoctorCommand;
