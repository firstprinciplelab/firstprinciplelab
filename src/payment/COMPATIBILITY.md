# Compatibility Contract

RawNode Payment 2 keeps the original package name, CommonJS constructor, entry points, public method names, provider lookup errors, provider-native legacy result shapes, queued helper behavior, and customer-cache semantics.

## CommonJS

```js
const Payment = require('payment');
const payment = new Payment(config, options);
```

`require('payment')`, `require('payment/legacy')`, `require('payment/src')`, and the historical `src/submodules/app`, `payment`, `provider`, `providers/stripe`, `jobQueue`, `queue`, `cache`, and `rateLimiter` paths remain compatibility adapters.

## Additive behavior

Legacy methods accept an optional execution-options argument. Existing two-argument calls are unchanged. New fluent aliases such as `using()` and the asynchronous `enterprise()` loader are additive.

## Result policy

- Legacy methods return provider-native objects unless `{ normalized: true }` is supplied.
- `PaymentManager.execute()` and fluent builders return `PaymentResult` unless `{ raw: true }` is supplied.
- `PaymentResult.raw` keeps the provider-native response available.

## Profiles

`v1` is the compatibility profile. Applications can migrate one operation at a time to `strict`, then to durable `enterprise` or `production` profiles.

## Deep imports

Deep internal imports are discouraged, but the historically used paths are retained as adapters. New code should use the package export map.
