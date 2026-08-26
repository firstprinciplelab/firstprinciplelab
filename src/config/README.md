# RawNode Config

RawNode Config is a zero-dependency, immutable, schema-aware configuration platform for RawNode and modern Node.js. It preserves the original callable API while adding a canonical enterprise kernel, transactional publication, signed distributed patches, bounded history and audit trails, typed schemas, secret-provider references, production policy, and operational tooling.

```js
import config, { createConfig } from 'rawnode-config';

const isolated = createConfig({ profile: 'strict' });
isolated.loadSnapshot({
  app: { name: 'RawNode', port: '3000' },
  features: { billing: false },
});

isolated('app').get('name');       // RawNode
isolated.getInteger('app.port');  // 3000
```

The default export remains callable and the named `config` singleton remains available. Existing applications can upgrade without changing ordinary reads, namespaces, loaders, merge precedence, plugins, snapshots, or return shapes.

## What 2.0 adds

- One canonical `ConfigKernel` behind the callable singleton, advanced `Config`, and manager adapters.
- `compat`, `strict`, and `production` behavior profiles.
- Atomic candidate preparation and snapshot publication.
- Copy-on-write transactions with structural sharing.
- Recursive schema compilation, coercion, sensitive-path metadata, migrations, and generated declarations.
- HMAC-SHA-256 and Ed25519 patch envelopes with key IDs, expiry, base hashes, sequence checks, and replay protection.
- Bounded, tamper-evident audit history and rollback verification.
- Signed, atomic last-known-good artifacts.
- Tenant and request overlays backed by `AsyncLocalStorage`.
- Secret-provider references with TTL, stale-while-revalidate, and single-flight resolution.
- Bounded validation worker pools, lifecycle ownership, diagnostics, metrics, and Prometheus text output.
- Environment linting, sanitization, schema generation, and parser-parity checks.
- First-party type declarations and package-consumer contract tests.

No runtime npm dependencies are introduced.

## Compatibility profiles

| Profile | Intended use | Snapshot freezing | Unknown keys | Runtime mutation | Executable config | Trusted tenant resolver |
|---|---|---:|---|---:|---:|---:|
| `compat` | Existing applications | Optional | Preserve | Existing opt-in behavior | Allowed | Not required |
| `strict` | Development and CI | Yes | Warn | Explicit opt-in | Allowed | Not required |
| `production` | Production | Yes | Reject | Disabled by default | Disabled by default | Required when tenancy is configured |

The default is `compat`. Upgrading the package alone does not silently enable production restrictions.

```js
const config = createConfig({
  profile: process.env.RAWNODE_CONFIG_PROFILE || 'compat',
});
```

## Layer precedence

The compatibility service retains the established deterministic order:

```text
defaults → base → environment → environment overlay → secrets → local → runtime
```

Arrays continue to replace by default. Filename namespaces and existing config directories retain their current behavior.

## Schemas and generated types

```js
const config = createConfig({ profile: 'strict' });

config.defineSchema('http', {
  type: 'object',
  unknownKeys: 'reject',
  required: ['port'],
  properties: {
    port: { type: 'port' },
    timeout: { type: 'duration', default: '5s' },
    maxBody: { type: 'bytes', default: '2mb' },
    apiKey: { type: 'string', sensitive: true },
  },
});

config.loadSnapshot({
  http: { port: '3000', apiKey: 'injected-at-runtime' },
});

await config.generateTypes({ path: 'types/config.generated.d.ts' });
```

The generated declaration includes a path union and a recursive `ConfigPathValue` type, so valid paths can resolve to their inferred value type.

CLI equivalent:

```bash
rawnode-config schema:types config/schema.json \
  --namespace app \
  --out types/config.generated.d.ts
```

## Transactions

Transactions stage immutable copy-on-write updates, validate the complete candidate, run policy and hooks, calculate a diff, and publish through one atomic snapshot swap.

```js
await config.transaction(async (tx) => {
  tx.set('features.checkout', true);
  tx.merge({ timeout: '3s' }, 'http');
});
```

The lower-level kernel API exposes dry runs:

```js
const tx = config.enterprise.kernel.transaction({ actor: 'deploy' });
tx.set('features.checkout', true);
console.log(tx.dryRun().changedPaths);
await tx.commit();
```

## Secret references

Secret values do not need to enter snapshots.

```js
config.registerSecretProvider('vault', {
  async resolve(ref, context) {
    return { value: await context.client.read(ref.key), version: '42' };
  },
});

const reference = config.secretRef('vault', 'apps/rawnode/jwt');
const secret = await config.resolveSecretRef(reference);
```

Built-in providers cover environment and root-confined files. Custom providers use the same zero-dependency contract.

## Signed runtime patches

```js
import { PatchKeyRing, createPatchEnvelope } from 'rawnode-config/control-plane';

const keys = new PatchKeyRing({
  hmacKey: process.env.RAWNODE_CONFIG_PATCH_HMAC_KEY,
  kid: '2026-primary',
});

const envelope = createPatchEnvelope({
  environment: 'production',
  application: 'api',
  baseVersion: config.version(),
  baseHash: config.hash(),
  sequence: 1001,
  actor: 'deployment-service',
  reason: 'enable checkout',
  operations: [{ op: 'set', path: 'features.checkout', value: true }],
});

envelope.signature = keys.sign(envelope);
await config.applyPatchEnvelope(envelope);
```

Production deployments should use an atomic nonce store. The included Redis nonce adapter uses a single `SET ... NX PX` claim operation when connected to RawNode Redis.

## Tenant and request views

```js
const config = createConfig({
  profile: 'production',
  tenantResolver: (request) => request.auth.tenantId,
});

config.loadSnapshot({
  tenants: {
    acme: { features: { invoices: true } },
  },
});

const tenantConfig = config.forRequest(request);
tenantConfig.get('features.invoices');
```

Production refuses tenant configuration without a trusted resolver. Client-controlled tenant headers are accepted only by compatibility mode.

## Last-known-good recovery

```js
const config = createConfig({
  profile: 'production',
  lastKnownGood: {
    enabled: true,
    path: 'storage/framework/config/last-known-good.json',
    hmacKey: process.env.RAWNODE_CONFIG_LKG_HMAC_KEY,
    requireSignature: true,
  },
});
```

Artifacts are written through a synced file handle, atomically renamed, hashed, and optionally HMAC-signed. Tampered artifacts are rejected.

## Environment tooling

```bash
rawnode-config env:audit .env --production --json
rawnode-config env:sanitize .env --out .env.enterprise.example --dedupe
rawnode-config env:schema .env --out config/env.enterprise.schema.json --production
```

Audit output never contains secret values. It reports key names, positions, value shapes, duplicate assignments, unresolved references, policy findings, and rotation requirements.

The published package includes safe, generated artifacts at `examples/environment.enterprise.example` and `examples/config-env.schema.json`. Copy the example into an application-owned `.env` file and inject credentials through the deployment secret boundary; never edit the package copy in place.

## Operations CLI

```bash
rawnode-config doctor --profile production --env .env --json
rawnode-config surface --json
rawnode-config snapshot --root . --env production --out config/.compiled-snapshot.mjs
rawnode-config snapshot:verify storage/framework/config/last-known-good.json --require-hmac
rawnode-config patch:sign operations.json --out patch.json
rawnode-config patch:verify patch.json
rawnode-config bench --iterations 1000000 --keys 10000 --json
```

Run `rawnode-config help` for the complete command surface.

## Package subpaths

```text
rawnode-config
rawnode-config/core
rawnode-config/advanced
rawnode-config/enterprise
rawnode-config/kernel
rawnode-config/schema
rawnode-config/security
rawnode-config/control-plane
rawnode-config/observability
rawnode-config/env
rawnode-config/compatibility
rawnode-config/testing
rawnode-config/manager
rawnode-config/http
rawnode-config/pubsub
rawnode-config/plugins
rawnode-config/console
rawnode-config/config
```

Every documented subpath has a first-party declaration file and is checked as an installed package consumer.

## Production baseline

At minimum:

```env
RAWNODE_CONFIG_PROFILE=production
RAWNODE_CONFIG_PATCH_REQUIRE_SIGNATURE=true
RAWNODE_CONFIG_LKG_ENABLED=true
RAWNODE_CONFIG_LKG_REQUIRE_SIGNATURE=true
RAWNODE_CONFIG_PATCH_HMAC_KEY=<inject-securely>
RAWNODE_CONFIG_LKG_HMAC_KEY=<inject-securely>
APP_DEBUG=false
```

Also provide a trusted tenant resolver when tenant configuration exists, disable file watching unless intentionally required, load secrets through a provider, and generate a redacted signed deployment snapshot.

## Verification

```bash
npm run check
npm test
npm run check:types
npm run check:consumer
npm run bench
```

The suite covers legacy surface compatibility, package exports, reload publication, ESM cache busting, schema normalization, worker backpressure, signed patches, replay defense, audit chaining, rollback, last-known-good tamper detection, secret references, tenant policy, distributed convergence, structural sharing, and environment safety.
