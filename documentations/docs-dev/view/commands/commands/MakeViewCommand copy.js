'use strict';

// src/console/commands/MakeViewCommand.js

import { Command } from '../Command.js';
import fs from 'node:fs/promises';
import path from 'node:path';

const DEFAULT_EXT = '.rnv';

function normalizeViewRelPath(viewName) {
  let n = String(viewName ?? '').trim();
  if (!n) return '';

  // Normalize Windows separators + remove leading slashes
  n = n.replace(/\\/g, '/').replace(/^\/+/, '');

  if (n.includes('\0')) {
    throw new Error('Invalid view name (NUL byte).');
  }

  // Match loader semantics: only treat ".rnv" as a real template extension.
  // This keeps dot-notation working: "layouts.app" should NOT be treated as ext ".app".
  const rawExt = path.extname(n);
  const hasKnownExt = rawExt && rawExt.toLowerCase() === DEFAULT_EXT;

  let base = hasKnownExt ? n.slice(0, -rawExt.length) : n;

  // Dot-notation only when caller did not provide path separators:
  // layouts.app -> layouts/app
  if (!base.includes('/')) {
    base = base.replace(/\./g, '/');
  }

  // Clean up accidental doubles
  base = base.replace(/\/+/g, '/');
  if (base.startsWith('/')) base = base.slice(1);

  // Traversal + invalid segment guards
  const parts = base.split('/');
  for (const seg of parts) {
    // reject empty segments, "." / "..", and any segment containing ".."
    if (!seg || seg === '.' || seg === '..' || seg.includes('..')) {
      throw new Error(`Invalid view name segment "${seg}".`);
    }
  }

  return base + DEFAULT_EXT;
}

function relToDot(relPath) {
  const p = String(relPath || '').replace(/\\/g, '/');
  const noExt = p.toLowerCase().endsWith(DEFAULT_EXT) ? p.slice(0, -DEFAULT_EXT.length) : p;
  return noExt.split('/').filter(Boolean).join('.');
}

function isLayoutView(relPath) {
  const p = String(relPath || '').replace(/\\/g, '/');
  const noExt = p.toLowerCase().endsWith(DEFAULT_EXT) ? p.slice(0, -DEFAULT_EXT.length) : p;
  return noExt === 'layouts/app' || noExt.startsWith('layouts/');
}

function titleFromViewDot(viewDot) {
  const last = (String(viewDot || '').split('.').pop() || 'View').trim() || 'View';
  return last
    .replace(/[-_]/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .replace(/\b\w/g, ch => ch.toUpperCase());
}

function layoutStub() {
  // Uses your existing directives: @yield + @stack
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>@yield('title', 'RawNode')</title>

  @stack('head')
</head>
<body>
  @yield('content')

  @stack('scripts')
</body>
</html>
`;
}

function pageStub(viewDot) {
  const title = titleFromViewDot(viewDot);

  // Uses dot-notation layout: @extends('layouts.app')
  return `@extends('layouts.app')

@section('title')${title}@endsection

@section('content')
<div>
  <h1>${title}</h1>
  <p>View: <code>${viewDot}</code></p>
</div>
@endsection
`;
}

export class MakeViewCommand extends Command {
  constructor(app) {
    super(app);
    this.signature = 'make:view {name}';
    this.description = 'Create a new view template (.rnv) in resources/views';
  }

  async handle() {
    const name = this.argument('name');
    if (!name) throw new Error('View name is required');

    const rel = normalizeViewRelPath(name);
    if (!rel) throw new Error('View name is required');

    const viewsRoot = path.join(this.app.basePath, 'resources', 'views');
    const filePath = path.join(viewsRoot, rel);

    // Ensure final path stays inside resources/views (defense-in-depth)
    const rootAbs = path.resolve(viewsRoot);
    const fileAbs = path.resolve(filePath);

    if (fileAbs !== rootAbs && !fileAbs.startsWith(rootAbs + path.sep)) {
      throw new Error('Invalid view path (outside resources/views).');
    }

    await fs.mkdir(path.dirname(fileAbs), { recursive: true });

    const viewDot = relToDot(rel);
    const template = isLayoutView(rel) ? layoutStub() : pageStub(viewDot);

    try {
      // Atomic create: fail if exists
      await fs.writeFile(fileAbs, template, { encoding: 'utf8', flag: 'wx' });
    } catch (e) {
      if (e && e.code === 'EEXIST') {
        this.error(`View [${viewDot}] already exists!`);
        return;
      }
      throw e;
    }

    const relDisplay = path.relative(this.app.basePath, fileAbs).replace(/\\/g, '/');
    this.info(`View [${viewDot}] created: ${relDisplay}`);
  }
}
