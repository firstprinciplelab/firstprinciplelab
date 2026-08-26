import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

const roots = ['examples', 'applications', 'docs', 'tools', 'benchmarks'];
const forbidden = [/\/\/\s*omitted for brevity/i, /\/\/\s*existing implementation/i, /\/\/\s*add your logic/i, /\/\/\s*TODO\b/i, new RegExp('configure as ' + 'needed', 'i')];
async function walk(directory, output = []) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) await walk(absolute, output);
    else if (entry.isFile() && !entry.name.endsWith('.json')) output.push(absolute);
  }
  return output;
}

test('cookbook source contains no prohibited placeholder implementation text', async () => {
  const files = [];
  for (const root of roots) await walk(root, files);
  for (const file of files) {
    const source = await readFile(file, 'utf8');
    for (const pattern of forbidden) assert.equal(pattern.test(source), false, `${file} matches ${pattern}`);
  }
});
