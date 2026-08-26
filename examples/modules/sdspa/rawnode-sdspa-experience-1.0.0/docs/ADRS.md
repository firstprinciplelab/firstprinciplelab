# Architecture Decision Records

## ADR-001: Runtime-owned application contracts

**Decision:** Place application, shell, page, registry, context, convention, compiler, and effective-descriptor contracts under `src/sdspa/application/`.

**Reason:** Everyday application code must not depend on Studio as the runtime authority. Studio remains a consumer and compatibility surface.

## ADR-002: One effective descriptor

**Decision:** Merge all authoring levels into one immutable effective descriptor before rendering.

**Precedence:** global → application → shell → group → page → route → request.

## ADR-003: Pre-render response integration

**Decision:** Compile effective page and layout data before `view.render()` or `view.renderDocs()`.

**Reason:** Direct requests and SDSPA requests must render from the same application contract.

## ADR-004: Preserve canonical manager/client

**Decision:** Keep `SdspaManager` and `SdspaClient` as the sole execution authorities.

**Reason:** The new layer is an authoring compiler and UX observer, not another runtime.

## ADR-005: Manifest-backed production

**Decision:** Development discovery is optional; production imports bounded, fingerprinted definitions from a compiled manifest.

## ADR-006: Explicit clearing

**Decision:** `undefined` inherits; `SDSPA_CLEAR` clears.

**Reason:** Omission and deliberate removal must not be ambiguous.

## ADR-007: Delayed navigation feedback

**Decision:** Delay visible feedback to prevent flicker, while acknowledging navigation immediately through state/ARIA markers.

## ADR-008: Generate browser code only when needed

**Decision:** Minimal pages create a definition and view. A browser module is generated only when requested.

## ADR-009: Keep explicit APIs

**Decision:** Preserve complete route options, low-level descriptors, protocol classes, and existing aliases.

## ADR-010: Explainability is mandatory

**Decision:** Every effective field records an origin; one command explains the resulting page contract.
