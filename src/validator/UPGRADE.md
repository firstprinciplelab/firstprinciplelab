# Upgrade Guide: Validator 2 to Validator 3

## 1. Install without changing application code

Replace the module files or apply the supplied RawNode overlay. Keep `VALIDATOR_PROFILE=legacy` initially. Run:

```bash
node raw validator:compatibility
node raw validator:doctor
node raw validator:parity
```

No controller, FormRequest, middleware, or legacy schema changes are required.

## 2. Build the production manifest

Register schemas through Validation Studio or `validator.manifest`, then run:

```bash
node raw validator:manifest:build --write
node raw validator:manifest:verify --compare-current
```

Production deployments should treat a manifest mismatch as a release failure.

## 3. Enable universal validation selectively

Start with portable schemas and shadow execution. Resolve any reported differences before returning universal results directly.

## 4. Add browser validation

Expose only browser-safe manifests. Load `validator/browser` or the RawNode browser asset alias, register the manifest, and mount forms using `data-rn-validator`.

Database, DNS, SMTP, filesystem, stream, and private callback rules stay server-side. Use `hybrid` or `authoritative` mode for those schemas.

## 5. Move to stricter profiles

Adopt `strict`, then `enterprise`, then the opt-in `production` profile. Profile changes are application decisions; the package does not silently strengthen the legacy default.

## Rollback

The upgrade is additive. Reverting the package restores v2 behavior because existing application schemas and bindings were not migrated destructively. Browser manifests and Studio artifacts can remain unused without affecting legacy validation.
