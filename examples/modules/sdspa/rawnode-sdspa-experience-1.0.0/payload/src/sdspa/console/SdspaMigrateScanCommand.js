'use strict';

import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { option, write } from './support.js';

const REPEATED = Object.freeze([
  'layout',
  'target',
  'layoutTarget',
  'layoutVersion',
  'layoutKey',
  'buildId',
  'titleStrategy',
  'morph',
  'preserveScroll',
]);

export class SdspaMigrateScanCommand {
  constructor(app = null) { this.app = app; }
  static signature = 'sdspa:migrate:scan {--path=routes : Source path} {--json : Emit JSON}';
  static command = 'sdspa:migrate:scan';
  static description = 'Scan application sources for repeated SDSPA shell boilerplate without rewriting files.';
  signature = SdspaMigrateScanCommand.signature;
  description = SdspaMigrateScanCommand.description;

  async handle() {
    const root = path.resolve(this.app?.rootPath || this.app?.basePath || process.cwd());
    const relative = String(option(this, 'path', 'routes'));
    const target = path.resolve(root, relative);
    const files = await walk(target);
    const findings = [];
    for (const file of files) {
      const source = await readFile(file, 'utf8');
      const fields = REPEATED.filter((field) => new RegExp(`\\b${field}\\s*:`).test(source));
      if (fields.length < 3) continue;
      findings.push({
        file: path.relative(root, file).split(path.sep).join('/'),
        fields,
        recommendation: fields.length >= 6
          ? 'Move shared values into an SdspaApplicationDefinition/SdspaShellDefinition.'
          : 'Replace repeated values with an application or page definition.',
      });
    }
    write(this, { ok: true, root: relative, scanned: files.length, findings });
    return findings.length ? 2 : 0;
  }
}

async function walk(root, output = []) {
  let entries;
  try { entries = await readdir(root, { withFileTypes: true }); }
  catch (error) { if (error.code === 'ENOENT') return output; throw error; }
  for (const entry of entries) {
    const file = path.join(root, entry.name);
    if (entry.isDirectory()) await walk(file, output);
    else if (entry.isFile() && /\.(?:m?js)$/i.test(entry.name)) output.push(file);
  }
  return output;
}

export default SdspaMigrateScanCommand;
