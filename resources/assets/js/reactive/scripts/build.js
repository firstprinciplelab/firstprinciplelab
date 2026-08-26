

'use strict';

// resources/assets/js/reactive/scripts/build.js

/**
 *  build.js
 * * THE ZERO-DEPENDENCY BUNDLER (ESM Version)
 * * Uses Node.js 'fs' to merge the RawNode Core into a single optimized file.
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

// --- ESM Compatibility for __dirname ---
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// --- Configuration ---
// Adjust '..' if your folder structure is deeper
const SRC_DIR = path.join(__dirname, '../src');
const DIST_DIR = path.join(__dirname, '../dist');
const OUTPUT_FILE = path.join(DIST_DIR, 'rawnode.js');

// Ensure dist exists
if (!fs.existsSync(DIST_DIR)) {
    fs.mkdirSync(DIST_DIR);
}

console.log('⚡ RawNode: Starting Zero-Dependency Build...');
const timerStart = Date.now();

// 1. Read Core Files
// Order matters! Reactivity must come before HTML.
const files = [
    { name: 'core/reactivity.js', content: '' },
	    { name: 'core/store.js', content: '' },      // <-- NEW
		{ name: 'core/router.js', content: '' },    // <-- ADD THIS
		{ name: 'core/resource.js', content: '' }, // <-- NEW
		{ name: 'core/client.js', content: '' }, // <-- NEW
		{ name: 'core/socket.js', content: '' }, // <-- NEW
		{ name: 'core/storage.js', content: '' }, // <-- NEW
		{ name: 'server/render.js', content: '' }, // <-- NEW
    { name: 'renderer/reconcile.js', content: '' },
	{ name: 'renderer/view.js', content: '' }, // <-- CHANGED from blade.js
    { name: 'renderer/html.js', content: '' }
];




files.forEach(file => {
    const filePath = path.join(SRC_DIR, file.name);
    try {
        file.content = fs.readFileSync(filePath, 'utf8');
    } catch (err) {
        console.error(`❌ Error reading ${filePath}:`, err.message);
        process.exit(1);
    }
});

// 2. Process & Concatenate
let bundleContent = `/**
 * RawNode Reactive Framework - Production Bundle
 * Built: ${new Date().toISOString()}
 */
`;

// Helper: Strip imports/exports to merge scopes
function cleanModule(content) {
    return content
        // Remove imports
        .replace(/import .*? from .*?;/g, '')
        // Remove 'export' keyword from functions/consts
        .replace(/export function/g, 'function')
        .replace(/export const/g, 'const')
        // Remove default exports
        .replace(/export default/g, '');
}

files.forEach(file => {
    console.log(`   Merging: ${file.name}`);
    bundleContent += `\n/* --- ${file.name} --- */\n`;
    bundleContent += cleanModule(file.content);
});

// 3. Append Public API Exports
bundleContent += `
/* --- Public API --- */
export {
    createSignal,
    createEffect,
    createMemo,
	createStore,   // <-- NEW
	createRouter,  // <-- ADD THIS
	createResource, // <-- NEW
	createClient,      // <--- 2. ADD THIS LINE
	createSocket, // <--- ADD THIS
	createPersistedSignal, // <-- NEW
	onMount,     // <-- NEW
    onCleanup,   // <-- NEW
	renderToString, // <-- NEW
    reconcile,
	view, // <-- CHANGED from blade

    html
};
`;

// 4. Write Output
fs.writeFileSync(OUTPUT_FILE, bundleContent);

const timerEnd = Date.now();
console.log(`✅ Build complete in ${timerEnd - timerStart}ms!`);
console.log(`📂 Output: ${OUTPUT_FILE}`);
