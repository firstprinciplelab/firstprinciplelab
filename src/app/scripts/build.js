import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// 1. Recreate __dirname for ESM
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ROOT = path.resolve(__dirname, '..');
const TARGET_DIR = path.join(ROOT, 'target', 'release');

console.log('🦀  Building RawNode Rust Core...');

try {
    // 2. Compile Rust (Inherit stdio to see cargo output)
    execSync('cargo build --release', { stdio: 'inherit', cwd: ROOT });

    // 3. Identify the Binary based on OS
    let binaryName;
    if (process.platform === 'win32') {
        binaryName = 'rawnode_ffi.dll';
    } else if (process.platform === 'darwin') {
        binaryName = 'librawnode_ffi.dylib';
    } else {
        binaryName = 'librawnode_ffi.so';
    }

    const srcPath = path.join(TARGET_DIR, binaryName);
    const destPath = path.join(ROOT, 'rawnode.node');

    // 4. Move to Root
    if (fs.existsSync(srcPath)) {
        fs.copyFileSync(srcPath, destPath);
        console.log(`✅  Native Module Ready: ${destPath}`);
    } else {
        throw new Error(`Binary not found at ${srcPath}. Did the cargo build fail?`);
    }

} catch (err) {
    console.error('❌  Build Failed');
    console.error(err.message);
    process.exit(1);
}
