# RawNode Live Next-Level Upgrade

This upgrade package keeps the existing tuple protocol and `raw-data` / `raw-checksum` compatibility while adding the enterprise-grade runtime contracts discussed in the review.

## Implemented server upgrades

- Versioned protocol envelope support through `src/protocol/LiveProtocol.js`.
- Canonical checksum/security path through `src/security/checksum.js`.
- Backward-compatible `src/components/checksum.js` shim so old imports no longer maintain a second security implementation.
- Production secret enforcement through `assertLiveSecretConfigured()`.
- Signed snapshot envelope: component name, cid, data, props, user/tenant fields, issued/expiry times, nonce, revision, and allowed actions.
- Explicit action exposure through `static actions` and the fluent `action()` builder.
- Action middleware and validation hooks.
- Payload byte limits, sync sanitization, path depth limits, and prototype-pollution rejection.
- Room name validation and room policy authorization through `LiveRoomPolicy`.
- `LiveStateStore` abstraction with memory and Redis drivers.
- Idempotency keys for duplicate action replay.
- Structured counters/histograms and Prometheus-style output through `LiveMetrics`.
- `LiveDoctorCommand` for runtime diagnostics.
- `LiveCluster` skeleton for Redis-backed cross-node broadcast integration.
- `LiveComponent` lifecycle hooks: `boot`, `hydrated`, `dehydrateHook`, `beforeAction`, `afterAction`, `rendering`, `rendered`, `exception`, and `destroy`.
- `LiveForm` server helper for fluent forms and validation.

## Implemented client upgrades

- `window.RawNode.live` is merged, not overwritten.
- Browser notification permission is no longer requested on page load.
- Public `RawNode.notifications.requestPermission()` helper added for user-gesture permission prompts.
- Bounded offline/backpressure queue with max packet count, max bytes, overflow policy, drop tracking, and lifecycle events.
- Public `RawNode.connectionState()` helper.
- v2 snapshot/signature fields are sent with actions when present.
- v2 envelopes are accepted by the inbound packet normalizer.
- Component patching updates `raw-snapshot` and `raw-signature` from server responses.

## Validation performed

```bash
cd /mnt/data/rawnode-live-nextlevel
find src resources/assets/js -name '*.js' -print0 | xargs -0 -n1 node --check
node --test tests/live/*.test.js
```

All syntax checks passed and the included Live tests passed.

## Recommended rollout order

1. Copy `config/live.js` into your app config and set `LIVE_SECRET` or `live.keys` before production boot.
2. Replace the server Live module files with this package.
3. Replace `resources/assets/js/live.js` with the upgraded client file.
4. Start in compatibility mode with `live.actions.explicit = false` outside production, then add `static actions` to every component.
5. Enable `LIVE_EXPLICIT_ACTIONS=true` after all components declare public actions.
6. Add room authorization callbacks for tenant/private channels.
7. Expose metrics through your existing RawNode metrics endpoint using `app.resolve('live.metrics').prometheus()`.
