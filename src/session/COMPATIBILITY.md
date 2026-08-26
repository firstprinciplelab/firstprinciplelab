# Compatibility Contract

This upgrade is compatibility-first. `compat` remains the default profile.

## Public surface preserved

The checked compatibility manifest covers the original public exports and prototype methods for:

- `SessionManager`
- `MemoryStore`
- `NativeStore` / `Store`
- `RedisStore`
- `MongoStore`
- `EncryptedStore`
- `SessionInvalidationBus`
- `MemorySessionRegistry`
- `SessionSerializer`
- `SessionMetrics`
- `SessionDoctorCommand`
- `CryptoStrategy`
- cookie, crypto, serialization, tracker, store-contract, CSRF, and metrics helpers

The default export remains `createSessionMiddleware`.

## Behavioral compatibility preserved

- `req.session.foo` direct reads and writes remain valid.
- Existing fluent methods retain their names and expected chaining behavior.
- Existing stateful and stateless v1/v2 tokens remain readable.
- Existing encrypted payloads remain readable through compatibility decoding.
- Original records containing inline `__flash` and `__csrf` fields remain readable.
- Existing store constructor forms remain accepted.
- `resave: false`, `saveUninitialized`, `rolling`, `destroyEmpty`, `writeMode`, `commitOnClose`, and trusted-proxy options remain accepted.
- Existing cookie profiles and prefix policies remain accepted.
- Existing Foundation and standalone provider paths resolve the same provider class.

## Intentional correctness changes

These changes correct defects rather than remove behavior:

1. Installing framework methods no longer marks a session dirty.
2. `keepCsrfWhenEmpty: true` now keeps CSRF-only sessions instead of deleting them.
3. Consumed stateless flash data is reissued so it cannot reappear.
4. `maxSessionBytes` applies to the actual persistence path.
5. request-aware cookie prefixes are resolved consistently for both read and write.
6. `has()` now distinguishes a missing key from a present `null` value.
7. tenant invalidation is actually published.
8. atomic conflict modes cannot silently degrade to ordinary writes.
9. commit failures do not permanently lock a request into a false “committed” state.
10. mutations made during store I/O are persisted in a later bounded pass.

## Additive APIs

The upgrade adds request-local `Session` facade/context exports, `request.sessionId`, and non-enumerable response helpers (`with`, `withInput`, `withErrors`, and status variants). Existing `request.sessionID`, response methods, and application properties are preserved; helpers are installed only when a name is not already present.

The enterprise types, profiles, stores, registries, revocation services, invalidation transports, commit queue, diagnostics, health, flight recorder, testing utilities, and commands are additive.

## Compatibility checks

```bash
node tools/check-compatibility.js
node --test tests/contract/*.test.js
```

The manifest lives at `contracts/v1-public-manifest.json` and should be updated only through an intentional major-version compatibility decision.
