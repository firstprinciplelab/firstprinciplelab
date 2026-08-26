# RawNode Browser Import Maps

RawNode View now treats browser import maps as a first-class, validated runtime
service rather than a string-concatenation helper.

## 1. Persistent layout usage

Render the map in the document `<head>` before every module script that uses a
mapped specifier:

```rnv
<!doctype html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">

    @importmap
    @importmapPreload(['#reactivity', '#ws'])

    <script type="module" src="{{ asset('js/app.js') }}"></script>
</head>
<body data-sdspa="1">
    <main id="app" data-router-outlet>
        @yield('content')
    </main>
</body>
</html>
```

For SPA and SDSPA applications, keep `@importmap` in the persistent layout. Do
not emit a new import map from each page fragment.

## 2. Browser imports

With the canonical `#ws` mapping:

```js
import {
  RawSocketClient,
  connect,
  io,
} from '#ws';

const socket = new RawSocketClient(
  `${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/ws`,
  { autoConnect: false },
);

socket.connect();
```

Dynamic import uses the same map:

```js
const {
  RawSocketClient,
} = await import('#ws');
```

Prefix mappings use native trailing-slash syntax:

```js
import {
  ClientWsRouter,
} from '#ws-client-routing/ClientWsRouter.js';
```

The configuration intentionally uses:

```js
'#router/': '/assets/js/reactive/router/'
```

rather than non-standard wildcard syntax such as `#router/*`.

## 3. Directive forms

Configured map:

```rnv
@importmap
```

Render options:

```rnv
@importmap({
  id: 'docs-importmap',
  pretty: true,
  once: true,
})
```

Custom map overlay:

```rnv
@importmap({
  imports: {
    '#feature': '/assets/js/features/feature.js',
  },
})
```

Subset map:

```rnv
@importmap({
  specifiers: ['#ws', '#reactivity'],
})
```

Module preloads:

```rnv
@importmapPreload(['#ws', '#reactivity'])
```

The aliases `@importMap`, `@importMapPreload`, and `@modulepreload` are also
available.

## 4. View helpers

```rnv
{{ importmap_has('#ws') }}
{{ importmap_resolve('#ws') }}
{{ importmap_json(null, { pretty: true }) }}
```

JavaScript-side access through the application:

```js
const importmap = app.importmap();

console.log(importmap.resolve('#ws'));
console.log(importmap.has('#reactivity'));
console.log(importmap.snapshot());
```

Container bindings:

```text
view.importmap
importmap.manager
```

## 5. Scopes

```js
export const scopes = {
  '/admin/': {
    '#controller/': '/assets/js/admin/controllers/',
  },
};
```

Resolution chooses the longest matching scope and then the longest matching
specifier prefix.

## 6. External origins

Production defaults to same-origin modules. Approve an external CDN explicitly:

```dotenv
IMPORTMAP_ALLOWED_ORIGINS=https://cdn.rawnode.org
IMPORTMAP_REQUIRE_HTTPS=true
```

Then map an alias:

```js
'#vendor': 'https://cdn.rawnode.org/vendor/index.js'
```

Dangerous protocols, control characters, unapproved origins, targets outside
allowed prefixes, invalid prefix pairs, excessive entry counts, and oversized
maps are rejected before rendering.

## 7. CSP

The helper reads the current request's CSP nonce through ViewServiceProvider and
renders it on the inline import-map script:

```html
<script type="importmap" nonce="...">...</script>
```

The result is returned as RawNode `TrustedHtml`, so strict raw-HTML view policy
does not escape the framework-generated script tag.

## 8. Diagnostics

```bash
node raw importmap:doctor
node raw importmap:list
node raw importmap:resolve '#ws'
```

Optional JSON endpoint:

```dotenv
IMPORTMAP_ENDPOINT=true
IMPORTMAP_ENDPOINT_PATH=/__rnv__/importmap.json
```

This endpoint is intended for diagnostics, deployment verification, and tooling.
The native browser import map remains inline in the layout.

## 9. Production environment controls

```dotenv
IMPORTMAP_ENABLED=true
IMPORTMAP_PROFILE=production
IMPORTMAP_SAME_ORIGIN=true
IMPORTMAP_REQUIRE_HTTPS=true
IMPORTMAP_ALLOWED_PREFIXES=/assets/
IMPORTMAP_ALLOWED_ORIGINS=
IMPORTMAP_MAX_IMPORTS=4096
IMPORTMAP_MAX_SCOPES=256
IMPORTMAP_MAX_SCOPE_IMPORTS=2048
IMPORTMAP_MAX_BYTES=1048576
IMPORTMAP_FAIL_FAST=true
IMPORTMAP_REQUIRE=#ws,#reactivity
IMPORTMAP_RENDER_ONCE=true
IMPORTMAP_PRETTY=false
IMPORTMAP_ENDPOINT=false
```

## 10. Deployment checklist

1. `@importmap` appears before the first module script.
2. `#ws` resolves to `/assets/js/rawnode-ws/client/index.js`.
3. The browser can request every mapped target with JavaScript MIME headers.
4. Prefix keys and values both end in `/`.
5. CDN origins are explicitly allow-listed.
6. CSP nonces are present when strict CSP is enabled.
7. SDSPA fragments do not attempt to replace the persistent map.
8. `node raw importmap:doctor` succeeds in CI and production boot.
