# Schema Manifests

A manifest is a browser-safe, deterministic representation of a compiled schema. It contains schema and protocol versions, schema ID/version, source build ID, target, public options, dependencies, fields, rule capabilities, deferred status, and a SHA-256 build ID.

`generatedAt` is excluded from integrity calculation so deterministic content retains the same build ID across builds. The manifest validator checks kind, versions, hash, byte limits, schema/field/rule ceilings, operation contracts, deferred argument disclosure, and sensitive metadata namespaces.

Registry manifests bundle multiple schemas and have their own build ID. Production deployment should build, write atomically, verify, and compare against the current registry before accepting traffic.
