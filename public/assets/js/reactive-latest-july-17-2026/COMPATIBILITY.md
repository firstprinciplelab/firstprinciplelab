# Compatibility Contract

This upgrade is additive. It intentionally preserves:

- Callable signals and `.set()`.
- Existing reactivity exports and aliases.
- Historical `component()` factory and singular `component/` paths.
- Existing directive syntax and named directive exports.
- Historical router exports and `router/legacy`.
- Blade inline templates, custom directives, control structures and `@error` blocks.
- Existing plugin installers and `bootPlugins()`.
- Compatibility globals through explicit `installLegacyGlobals()`.
- Existing Live event delivery and envelope-shaped acknowledgement results.

## Intentional modern names

- `componentBuilder()` is the fluent builder; `component()` remains the legacy callable factory.
- `createEnterpriseRouter()` is the transactional router; `createRouter()` remains the historical router.
- `createReactiveRuntime()` is the canonical owner of enterprise services.
- `ReactiveSecurityPolicy({ profile: 'strict' })` opts into stricter contracts.

## Profiles

| Profile | Intended use | Historical behavior |
|---|---|---|
| `compat` | Existing applications | Preserved by default |
| `development` | Diagnostics and source metadata | Mostly preserved with warnings |
| `production` | Bounded runtime and safe recovery | Escaped interpolation and hardened policies |
| `strict` | CSP/import/trusted-value enforcement | Requires explicit trusted operations |
| `test` | Deterministic validation | Test-oriented limits and schedulers |

Physical legacy source files remain present so existing relative imports continue to resolve. Canonical enterprise implementations live in dedicated top-level subsystems and are exposed through intentional package subpaths.
