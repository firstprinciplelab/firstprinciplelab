# Browser Validation

## Modes

- `local`: portable/browser rules only.
- `hybrid`: local feedback followed by server-only checks.
- `authoritative`: server validation drives the final result.
- `progressive`: native constraints first, universal validation as the form is used.

## State model

Each field tracks dirty, touched, visited, validating, pending, stale, valid, invalid, errors, warnings, revision, authority, and last validation time.

## Race safety

Every validation receives an operation ID and revision. Previous work is aborted when superseded. A response is committed only when its revision is still current. This prevents slow uniqueness or network checks from overwriting newer input state.

## Accessibility

The renderer sets native constraints, custom validity, `aria-invalid`, `aria-describedby`, `aria-busy`, field messages, an assertive error summary, and focus-first-error navigation.

## Security

Browser validation is advisory. The server must validate again before persistence, authentication, authorization, payment, file processing, or any side effect. Sensitive rule arguments and server implementation details are excluded from browser manifests.

## Build-free RawNode assets

The `resources/assets/js/validator` graph is self-contained; it never imports from backend `src` paths. Merge `config/importmap.validator.example.mjs` into the application import map:

```js
import { BrowserValidationRuntime } from '#validator/browser';
import { installValidatorDirectives } from '#validator/reactive';
```

`npm run check:browser-assets` verifies that the generated browser copy matches the canonical universal/browser source. `npm run sync:browser-assets` performs the deterministic synchronization after portable-runtime changes.
