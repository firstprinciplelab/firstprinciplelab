# RawNode Editor Example Suite

This directory contains **45 progressive examples** plus two complete applications. Every example directory has a runbook, expected behavior, cleanup/security/performance explanation, validation scope, and complete file payloads using the required Anchor/Action/Payload protocol.

## Run the executable suite

From the handbook package root:

```bash
node tools/validate-examples.mjs
```

The examples declare zero npm dependencies. They are designed to run inside the RawNode framework repository or another environment where the current `rawnode` package exports are installed.

Canonical cookbook entrypoints live under each directory's `src/`, `tests/`, `resources/`, or `routes/` subtree. Flat files retained beside them are compatibility mirrors from the initial cookbook generation; the catalog and release validator use the canonical structured paths.

## Canonical API rule

Use `rawnode/editor`, `rawnode/editor/client`, `rawnode/editor/testing`, and `rawnode/editor/config`. Inside RawNode server code, `#editor` is canonical. Enterprise/Studio server source is application-local in this package because the supplied root package does not publish `rawnode/editor/enterprise`.

## Index

| # | Directory | Topic | Layer | Accuracy |
|---:|---|---|---|---|
| 1 | [00-api-surface](00-api-surface/README.md) | Inspecting the Public API | Core, Client, Testing, Config | Source-verified, Executed in this response |
| 2 | [01-document-basics](01-document-basics/README.md) | Creating a Document | Core | Source-verified, Executed in this response |
| 3 | [01-document-basics](01-document-basics/README.md) | Normalizing Existing Data | Core | Source-verified, Executed in this response |
| 4 | [02-operations](02-operations/README.md) | Applying Operations | Core | Source-verified, Executed in this response |
| 5 | [02-operations](02-operations/README.md) | Conflict Detection | Core | Source-verified, Executed in this response |
| 6 | [03-renderers](03-renderers/README.md) | Rendering | Core | Source-verified, Executed in this response |
| 7 | [04-custom-schema](04-custom-schema/README.md) | Custom Server Block | Core | Source-verified, Executed in this response |
| 8 | [04-custom-schema](04-custom-schema/README.md) | Custom Mark | Core + Client schema | Source-verified, Executed in this response |
| 9 | [05-memory-engine](05-memory-engine/README.md) | In-Memory Standalone Editor | Core + Testing | Source-verified, Executed in this response |
| 10 | [05-memory-engine](05-memory-engine/README.md) | EditorManager and DocumentHandle | Core + Testing | Source-verified, Executed in this response |
| 11 | [06-framework-provider](06-framework-provider/README.md) | Framework Service Provider | Framework + Core | Source-verified, Integration example, Executed in this response |
| 12 | [06-framework-provider](06-framework-provider/README.md) | Configuration Profiles | Framework + Core | Source-verified, Executed in this response |
| 13 | [07-rawmongo](07-rawmongo/README.md) | RawMongo Persistence | Core + RawMongo | Source-verified, Deployment validation required |
| 14 | [07-rawmongo](07-rawmongo/README.md) | Migrations | Core + RawMongo schema | Source-verified, Executed in this response |
| 15 | [07-rawmongo](07-rawmongo/README.md) | Cache and Outbox | Core + Cache + Events | Source-verified, Executed in this response |
| 16 | [08-http-api](08-http-api/README.md) | HTTP API | Core + HTTP | Source-verified, Integration example, Executed in this response |
| 17 | [08-http-api](08-http-api/README.md) | Custom HTTP Controller | Core + HTTP | Source-verified, Integration example, Executed in this response |
| 18 | [09-browser-embed](09-browser-embed/README.md) | Minimal Browser Embed | Client + View | Source-verified, Integration example |
| 19 | [09-browser-embed](09-browser-embed/README.md) | Programmatic RawEditor Usage | Client | Source-verified, Integration example |
| 20 | [10-client-state](10-client-state/README.md) | RawEditorState | Client | Source-verified, Executed in this response |
| 21 | [11-offline](11-offline/README.md) | Browser Operation Helpers | Client | Source-verified, Executed in this response |
| 22 | [11-offline](11-offline/README.md) | Command Chaining | Client | Source-verified, Executed in this response |
| 23 | [11-offline](11-offline/README.md) | ClientSchema | Client | Source-verified, Executed in this response |
| 24 | [11-offline](11-offline/README.md) | OfflineOperationQueue | Client | Source-verified, Executed in this response |
| 25 | [12-realtime](12-realtime/README.md) | Realtime Using the Compatibility Client | Client compatibility | Source-verified, Compatibility example |
| 26 | [12-realtime](12-realtime/README.md) | Realtime Using RawSocketClient | Client + Enterprise transport | Source-verified, Integration example, Deployment validation required |
| 27 | [13-collaboration](13-collaboration/README.md) | Presence and Remote Cursors | Enterprise + Client UI integration | Source-verified, Executed in this response, Deployment validation required |
| 28 | [13-collaboration](13-collaboration/README.md) | Enterprise Transactions and Rebase | Enterprise | Source-verified, Executed in this response |
| 29 | [14-comments](14-comments/README.md) | Comments | Enterprise | Source-verified, Executed in this response |
| 30 | [15-revisions](15-revisions/README.md) | Revisions and Diff | Core | Source-verified, Executed in this response |
| 31 | [16-workflow](16-workflow/README.md) | Editorial Workflow | Enterprise | Source-verified, Executed in this response |
| 32 | [21-extensions-studio](21-extensions-studio/README.md) | Extension or Plugin | Enterprise SDK | Source-verified, Executed in this response, Application extension |
| 33 | [21-extensions-studio](21-extensions-studio/README.md) | Editor Studio | Studio | Source-verified, Application extension, Integration example |
| 34 | [22-reactive-view](22-reactive-view/README.md) | RawNode Reactive Integration | Studio + Reactive | Source-verified, Integration example |
| 35 | [22-reactive-view](22-reactive-view/README.md) | RawNode View and Import Maps | Studio + View | Source-verified, Integration example |
| 36 | [17-security](17-security/README.md) | Authentication and Authorization | Core + Auth + Access | Source-verified, Executed in this response, Integration example |
| 37 | [18-tenancy](18-tenancy/README.md) | Multi-Tenancy | Core + application scope | Source-verified, Executed in this response, Application extension |
| 38 | [17-security](17-security/README.md) | Security | Core + Enterprise security | Source-verified, Executed in this response |
| 39 | [17-security](17-security/README.md) | Rate Limiting | Core | Source-verified, Executed in this response |
| 40 | [19-observability](19-observability/README.md) | Metrics, Audit, Health, and Diagnostics | Core + Foundation | Source-verified, Executed in this response, Integration example |
| 41 | [19-observability](19-observability/README.md) | Events | Core + Events + Outbox | Source-verified, Executed in this response |
| 42 | [20-testing](20-testing/README.md) | Console Commands | Core + Foundation Console | Source-verified, Executed in this response, Integration example |
| 43 | [20-testing](20-testing/README.md) | Testing | Testing | Source-verified, Executed in this response |
| 44 | [20-testing](20-testing/README.md) | Error Handling | Core + HTTP | Source-verified, Executed in this response |
| 45 | [20-testing](20-testing/README.md) | Graceful Shutdown | Core + Foundation lifecycle | Source-verified, Executed in this response |
| App A | [article-editor](article-editor/README.md) | Complete Article Editor | Full application | Integration example; deployment validation required |
| App B | [enterprise-studio](enterprise-studio/README.md) | Enterprise Collaborative Documentation Studio | Full application | Application extension; deployment validation required |

## Accuracy language

- **Source-verified** means the API exists in the latest supplied source.
- **Executed in this response** means the Node example or its exact contract test ran successfully.
- **Integration example** means it requires a complete RawNode provider graph.
- **Deployment validation required** means it needs real RawMongo, Redis, browser, or network infrastructure.
- **Compatibility example** is preserved but not preferred.
- **Application extension** is built on current surfaces but is not part of the public Core package.

Machine-readable catalog: [`EXAMPLES.json`](EXAMPLES.json).
