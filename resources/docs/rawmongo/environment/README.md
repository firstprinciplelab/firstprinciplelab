# RawMongo environment profiles

These files are templates for RawNode's layered dotenv source plan. They contain no production credentials.

Recommended ownership:

1. `.env` — bootstrap and non-secret defaults.
2. `.env.d/*.env` — module fragments such as the supplied `41-live-rawmongo.env`.
3. `.env.environments/{environment}.env` — environment policy.
4. `.env.local` and `.env.{environment}.local` — workstation-local overrides.
5. `.env.secrets.local` or platform secret injection — URIs, passwords, TLS material, field-protection keys, and audit keys.
6. `process.env` — highest-precedence deployment injection.

`config/database.js` owns connection identity and credentials. `config/rawmongo.js` owns driver, ORM, observability, migration, and lifecycle policy. `config/bson.js` owns BSON behavior and budgets.
