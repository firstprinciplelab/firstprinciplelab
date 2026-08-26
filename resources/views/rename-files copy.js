// rename-files.js
// Usage:
//   node rename-files.js --ext html rnv
//   node rename-files.js --ext html rnv --recursive
//   node rename-files.js --ext md markdown --recursive

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const args = process.argv.slice(2);

let recursive = false;
let extensions = [];

for (let i = 0; i < args.length; i++) {
  if (args[i] === '--recursive') {
    recursive = true;
  } else if (args[i] === '--ext' && i + 2 < args.length) {
    extensions.push({
      from: args[i + 1].toLowerCase(),
      to: args[i + 2].toLowerCase()
    });
    i += 2;
  }
}

if (extensions.length === 0) {
  console.error('Error: No extensions provided. Use --ext <old> <new>');
  process.exit(1);
}

async function renameInDirectory(dir) {
  let renamedCount = 0;

  try {
    const entries = await fs.readdir(dir, { withFileTypes: true });

    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);

      if (entry.isDirectory() && recursive) {
        renamedCount += await renameInDirectory(fullPath);
        continue;
      }

      if (!entry.isFile()) continue;

      const ext = path.extname(entry.name).toLowerCase().slice(1); // without dot

      for (const { from, to } of extensions) {
        if (ext === from) {
          const newName = entry.name.slice(0, -from.length - 1) + '.' + to;
          const newPath = path.join(dir, newName);

          try {
            await fs.rename(fullPath, newPath);
            console.log(`Renamed: ${fullPath} → ${newName}`);
            renamedCount++;
          } catch (err) {
            console.error(`Failed to rename ${entry.name}: ${err.message}`);
          }

          break; // only apply first matching extension
        }
      }
    }
  } catch (err) {
    console.error(`Error reading ${dir}: ${err.message}`);
  }

  return renamedCount;
}

(async () => {
  console.log('Starting rename...');
  console.log('Recursive:', recursive);
  console.log('Extensions:', extensions.map(e => `${e.from} → ${e.to}`).join(', '));

  const totalRenamed = await renameInDirectory(process.cwd());

  console.log(`\nFinished. ${totalRenamed} file(s) renamed.`);
})();