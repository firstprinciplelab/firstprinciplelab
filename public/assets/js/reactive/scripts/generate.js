
'use strict';
// resources/assets/js/reactive/scripts/generate.js

/**
 * generate.js
 * * Static Site Generator (SSG) for RawNode.
 * * Pre-renders every route to a static .html file.
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { renderToString } from '../dist/rawnode.js';

// 1. Import your App's Route Map
// Note: We import the source file directly.
// (In a real setup, you might import a server-specific bundle, but this works for zero-dep)
import { routes } from '../src/routes.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.join(__dirname, '../dist');
const TEMPLATE_PATH = path.join(__dirname, '../index.html');

console.log('🚀 Starting Static Site Generation...');

// 2. Read the Shell (index.html)
let template = fs.readFileSync(TEMPLATE_PATH, 'utf8');

// 3. Loop through every route
for (const [routePath, componentFn] of Object.entries(routes)) {
    if (routePath === '404') continue;

    console.log(`   • Generating: ${routePath}`);

    // A. Render the Component to String
    const appHtml = renderToString(componentFn);

    // B. Inject into the Template
    // We replace the empty <div id="app"></div> with the populated one.
    // This assumes your index.html has <div id="app"></div>
    const pageHtml = template.replace(
        '<div id="app"></div>',
        `<div id="app">${appHtml}</div>`
    );

    // C. Determine Output Filename
    // /      -> index.html
    // /about -> about.html
    const fileName = routePath === '/' ? 'index.html' : `${routePath.substring(1)}.html`;
    const filePath = path.join(DIST_DIR, fileName);

    // D. Write File
    fs.writeFileSync(filePath, pageHtml);
}

console.log('✅ SSG Complete! Static files written to /dist');
