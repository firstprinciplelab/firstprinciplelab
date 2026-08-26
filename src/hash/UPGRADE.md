# Upgrade Guide

## Upgrade strategy

The enterprise runtime is designed for in-place adoption. Existing applications can replace the module without rewriting stored hashes or changing existing call sites.

## Step 1: Install the enterprise source

Keep the historical entrypoint:

```js
import hash from 'rawnode-hash';
```

Old code continues to use `hash()` and `hash.password`.

## Step 2: Register the provider

Add `HashServiceProvider` to RawNode's provider list. Existing applications with no `hash` or `hashing` configuration automatically use `focused-v1`.

## Step 3: Publish configuration

Use `config/hash.js`. Existing `hashing` configuration remains accepted.

```js
export default {
  profile: 'balanced',
  pepper: process.env.HASH_PEPPER,
  pepperId: '2026-07',
  execution: {
    mode: 'worker',
    scheduler: { concurrency: 8, maxActivePerTenant: 2 },
    worker: { size: 4 },
  },
};
```

Do not switch an existing application to `balanced` until its pepper and upgrade plan are ready.

## Step 4: Inspect the current population

```text
rawnode-hash hash:migrate-plan --file password-records.json --json
```

The planner reports formats and upgrade reasons without printing hashes.

## Step 5: Migrate on successful login

```js
const result = await hash.verifyAndUpgrade(password, user.password, {
  universal: true,
  profile: 'balanced',
});

if (result.ok && result.upgradedHash) {
  await users.compareAndSetPasswordHash(user.id, user.password, result.upgradedHash);
}
```

Use an atomic compare-and-set update so concurrent logins cannot overwrite a newer record.

## Step 6: Rotate peppers gradually

Keep the current and recent verification keys in the keyring. New records use the primary key; valid old records are marked for rehash. Retire old keys only after the migration window and account-recovery policy permit it.

## Step 7: Consolidate Auth

Resolve `auth.hasher` from the provider and replace independent AuthCrypto creation. The adapter still verifies AuthCrypto's historical three-part scrypt format.

## Step 8: Enable production validation

Set `HASH_VALIDATE_ON_BOOT=true`. Run:

```text
rawnode-hash hash:doctor --json
rawnode-hash hash:self-test --json
rawnode-hash hash:calibrate --target 250 --json
```

## Rollback

Because successful output formats remain supported, rollback does not require database conversion as long as the previous deployment can verify the profile used to create new records. Before enabling a new algorithm such as Argon2id, verify rollback runtime support or retain the upgraded deployment's verifier during the transition.
