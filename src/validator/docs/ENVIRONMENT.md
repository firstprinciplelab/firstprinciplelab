# Environment and Deployment Profiles

The package keeps `VALIDATOR_PROFILE=legacy` as its compatibility default. A safe rollout normally proceeds through `legacy`, `strict`, `enterprise`, and finally the opt-in `production` profile after compatibility and parity gates pass.

Copy `config/validator.env.example` into the application's environment convention and enable only the controls the deployment owns. RawNode Config may also supply the same values through `config.validator`.

## Recommended production gate

```dotenv
VALIDATOR_PROFILE=production
VALIDATOR_FREEZE_ON_BOOT=true
VALIDATOR_MANIFEST_REQUIRED=true
VALIDATOR_MANIFEST_VERIFY_ON_BOOT=true
VALIDATOR_MANIFEST_COMPARE_ON_BOOT=true
VALIDATOR_MANIFEST_FAIL_BOOT=true
VALIDATOR_COMPATIBILITY_ON_BOOT=true
VALIDATOR_COMPATIBILITY_REQUIRE_BASELINE=true
VALIDATOR_COMPATIBILITY_FAIL_BOOT=true
VALIDATOR_REMOTE_FAIL_CLOSED=true
VALIDATOR_REMOTE_EXPOSE_ERRORS=false
VALIDATOR_STUDIO_HOST=127.0.0.1
```

`VALIDATOR_STUDIO=true` makes the Studio services and commands available; it does not start an HTTP listener. `validator:studio:serve` is an explicit, guarded operation.

## Capacity controls

Every asynchronous queue should have both item and byte ceilings. Tune concurrency only after measuring adapter latency, memory, and event-loop delay. Worker threads are useful for sufficiently large portable CPU workloads; small validations usually remain faster on the main thread.

## Browser deployment

Build and verify the browser manifest during release, then publish it with the same application/import-map build. Database, DNS, SMTP, stream, filesystem, and private callback operations remain server-authoritative and are never serialized into the browser manifest.
