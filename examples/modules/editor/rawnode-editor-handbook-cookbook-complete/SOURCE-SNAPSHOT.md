# RawNode Editor Source Snapshot

This cookbook includes the Editor implementation surfaces required to execute and inspect its examples without depending on a separate generated source bundle.

## Included runtime trees

- `src/editor/src/editor/` — current Core, framework composition, persistence, protocol, security, rendering, diagnostics, console, and testing utilities.
- `src/editor/resources/assets/js/editor/` — current browser Editor Client plus Enterprise transport and Studio runtime.
- `src/editor/enterprise/` — additive protocol-v3 Enterprise and collaboration implementation used by the advanced examples.
- `src/editor/config/editor.js` — current Core configuration.
- `src/editor/database/migrations/` — current Editor migrations, including the enterprise tenant/workspace indexes.
- `src/foundation/providers/EditorServiceProvider.js` — current Foundation integration used by provider examples.
- `src/foundation/lifecycle/InvocationContext.js` — lifecycle capability boundary used by the provider.
- `.env.d/42-editor-pwa.env` — fail-closed production Editor provider profile used by deployment examples.

## Canonical package surfaces in this cookbook

The package self-reference exposes:

```js
import * as Core from 'rawnode/editor';
import * as Client from 'rawnode/editor/client';
import * as Testing from 'rawnode/editor/testing';
import config from 'rawnode/editor/config';
import * as Enterprise from 'rawnode/editor/enterprise';
import * as Transport from 'rawnode/editor/transport';
import * as Studio from 'rawnode/editor/studio';
```

The Enterprise, Transport, and Studio exports above are **cookbook-local packaging conveniences** for the bundled application source. The source audit and handbook separately identify which exports exist in the current RawNode framework package and which require an additive application/package export before production publication.

## Validation boundary

The bundled validator executes the cookbook examples and applications. Upstream module tests that depend on repository files not included in the supplied full-code export—such as historical installer fixtures—are retained as source references but are not represented as cookbook test passes.
