# RawNode SDSPA Application Experience 1.0.0

```text
Extreme depth internally.
Exceptional simplicity externally.
```

This zero-dependency overlay adds a canonical application/shell/page authoring model, effective-descriptor compiler, request-scoped page context, fluent routes, convention discovery, production manifests, explainability commands, concise generators, navigation feedback, types, tests, examples, and reversible installation to the existing RawNode SDSPA runtime.

It does **not** create another manager, router, browser client, page descriptor, layout descriptor, asset runtime, or history owner.

## 60-second quick start

```js
'use strict';

import { Router } from '#Router';

Router
  .sdspa('/about', 'about')
  .title('About')
  .name('about');

export default Router;
```

```rnv
<section>
  <h1>About</h1>
  <p>RawNode inherited the application shell and compiled the effective page.</p>
</section>
```

## Install

Dry run:

```bash
node install.mjs --root=/absolute/path/to/rawnode
```

Apply:

```bash
node install.mjs --root=/absolute/path/to/rawnode --apply
```

Rollback preview and apply:

```bash
node rollback.mjs --root=/absolute/path/to/rawnode
node rollback.mjs --root=/absolute/path/to/rawnode --apply
```

## Verify

```bash
node tools/check-source.mjs
node --test tests/*.test.mjs
tsc -p tsconfig.types.json --pretty false
node tools/test-installer.mjs
node tools/browser-validation.mjs
```

## Documentation

- `docs/REPORT.md` — definitive 30-section design and implementation report.
- `docs/SOURCE_AUDIT.md` — canonical runtime map and source classifications.
- `docs/ADRS.md` — architecture decisions.
- `docs/MIGRATION.md` — staged migration.
- `docs/BROWSER_VALIDATION.md` — CDP harness and current execution status.
- `CHANGE_LEDGER.md` — exact Anchor/Action/Payload record.
- `VALIDATION.json` — machine-readable evidence.
- `TEST_RESULTS.txt` — human-readable test summary.

## Examples

- `examples/minimal/` — one route and one view.
- `examples/support-portal/` — complete application/shell/pages/menu example.
- `examples/tenant-console/` — multi-tenant authorization, assets, modules, and import-map example.

## Runtime commands after installation

```bash
node raw sdspa:applications
node raw sdspa:pages
node raw sdspa:explain /about
node raw sdspa:compile
node raw sdspa:migrate:scan
```
