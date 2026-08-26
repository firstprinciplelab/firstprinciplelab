# RawNode environment cleanup package

Contents:

- `.env.cleaned.local` — drop-in local development file; current secret values are preserved.
- `.env.example` — safe template with secret material removed.
- `ENV-AUDIT.md` — duplicate, correctness, performance, and security report.
- `ENV-AUDIT.json` — machine-readable audit.
- `tools/env-audit.mjs` — zero-dependency duplicate/syntax checker.
- `install-env.mjs` — backup-aware installer.

## Install

```bash
node install-env.mjs /absolute/path/to/mama-africa-vip --dry-run
node install-env.mjs /absolute/path/to/mama-africa-vip
```

Then restart Node and validate:

```bash
node tools/env-audit.mjs /absolute/path/to/mama-africa-vip/.env
```

The installer never prints environment values. It creates a backup under
`storage/framework/env-backups/` before replacing `.env`.

## Security

The local file preserves the values from the uploaded `.env` for compatibility.
Rotate all active application, JWT, mail, UDP, session, Live, and hashing secrets
because the original configuration was shared for review. Do not commit `.env`.
