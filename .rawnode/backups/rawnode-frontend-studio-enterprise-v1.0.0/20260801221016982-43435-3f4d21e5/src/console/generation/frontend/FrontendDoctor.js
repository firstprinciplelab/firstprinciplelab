'use strict';

import { access, readFile, readdir } from 'node:fs/promises';
import path from 'node:path';

const REQUIRED = [
  'resources/assets/js/reactive/core/mvc.js',
  'resources/assets/js/reactive/component/client/index.js',
  'config/importmap.js',
];

export async function diagnoseFrontend(root = process.cwd()) {
  const projectRoot = path.resolve(root);
  const checks = [];
  for (const relative of REQUIRED) {
    checks.push(await fileCheck(projectRoot, relative));
  }

  const importmapPath = path.join(projectRoot, 'config/importmap.js');
  let importmap = '';
  try { importmap = await readFile(importmapPath, 'utf8'); } catch {}
  for (const alias of ['#mvc', '#reactive/component', '#frontend/']) {
    checks.push(Object.freeze({
      name: `import map ${alias}`,
      ok: importmap.includes(`'${alias}'`) || importmap.includes(`\"${alias}\"`),
      severity: alias === '#frontend/' ? 'warning' : 'error',
    }));
  }

  const commandDirectory = path.join(projectRoot, 'src/console/commands');
  let commandCount = 0;
  try { commandCount = (await readdir(commandDirectory)).filter((name) => /Frontend.*Command\.js$/.test(name)).length; } catch {}
  checks.push(Object.freeze({ name: 'frontend CLI commands', ok: commandCount > 0, details: { commandCount }, severity: 'error' }));

  const errors = checks.filter((check) => !check.ok && check.severity === 'error');
  const warnings = checks.filter((check) => !check.ok && check.severity === 'warning');
  return Object.freeze({
    ok: errors.length === 0,
    root: projectRoot,
    checks: Object.freeze(checks),
    errors: Object.freeze(errors),
    warnings: Object.freeze(warnings),
  });
}

async function fileCheck(root, relative) {
  try { await access(path.join(root, relative)); return Object.freeze({ name: relative, ok: true, severity: 'error' }); }
  catch { return Object.freeze({ name: relative, ok: false, severity: 'error' }); }
}
