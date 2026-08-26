import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

// Reconstruct __dirname for ESM
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

console.log('⚡ [RawNode] Starting Zero-Dep Build (ESM)...');

// 1. Execute Cargo Build
try {
  console.log('   -> Compiling Rust (release)...');
  execSync('cargo build --release', { stdio: 'inherit' });
} catch (e) {
  console.error('❌ Build failed.');
  process.exit(1);
}

// 2. Locate the Target
const platform = os.platform();
let libName = 'librawnode_ffi';
let extension = '';

if (platform === 'win32') {
  libName = 'rawnode_ffi';
  extension = '.dll';
} else if (platform === 'darwin') {
  extension = '.dylib';
} else {
  extension = '.so';
}

const binaryPath = path.join(__dirname, 'target', 'release', `${libName}${extension}`);
const finalPath = path.join(__dirname, 'index.node');

// 3. Move/Rename
if (!fs.existsSync(binaryPath)) {
  console.error(`❌ Could not find binary: ${binaryPath}`);
  process.exit(1);
}

fs.copyFileSync(binaryPath, finalPath);
console.log(`✅ Success! Binary linked: ${finalPath}`);
