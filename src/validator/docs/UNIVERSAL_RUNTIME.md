# Universal Runtime

Universal validation shares semantics, not impossible capabilities. A portable rule may execute in Node, a browser, or a worker. A database or network rule is represented in the same compiled plan but is deferred outside server targets.

## Compile phases

1. Parse legacy, object, tuple, manifest, or fluent syntax.
2. Normalize field descriptors.
3. Resolve rules and aliases.
4. Classify targets and capabilities.
5. Build field dependency and reverse-dependency graphs.
6. Detect contradictory bounds and unknown dependencies.
7. Compute async, worker-safe, and portable status.
8. Emit a deterministic build ID.

## Execution phases

1. Guard input shape and budgets.
2. Apply unknown-key policy.
3. Resolve defaults and coercion.
4. Run normalizers.
5. Enforce type contracts.
6. Run synchronous validators.
7. Validate nested schemas.
8. Run bounded asynchronous operations.
9. Execute schema refinements.
10. Apply transforms and produce the canonical result.

## Incremental validation

`compiled.affected(paths)` traverses reverse dependencies. Changing `password` therefore revalidates `password_confirmation` and any other field whose condition references it. `validateChanged()` uses that graph rather than re-running the entire schema.

## Wildcards

Wildcard paths are yielded lazily. The iterator enforces a maximum match count and never builds an unbounded concrete path array in the engine hot path.
