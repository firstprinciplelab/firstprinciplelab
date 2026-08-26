# Plugins and themes

## Plugins

A plugin has a stable name, optional version, registration hook, optional boot
hook, and optional dispose hook. Registration receives a constrained context
for aliases, themes, renderers, data sources, hooks, metrics, and the scoped
Colors instance. Duplicate handling is configurable and plugin cleanup is
owned by the runtime.

## Hooks

Listeners have priority, one-shot support, stable IDs, unregister functions,
recursion-depth protection, and sync or async dispatch. Failures can be thrown,
reported, or isolated.

## Themes

Themes define semantic roles rather than only color names. Required roles are
validated, themes can inherit, and each runtime has its own active theme.
Semantic roles let applications convey meaning consistently across ANSI, plain,
HTML, and token renderers.

## Transactional plugin batches

Use `runtime.plugins.plan()` to inspect deterministic dependency and ordering
resolution before installing anything. Use `runtime.plugins.useAll()` to install
a batch transactionally; dependencies, `before`, `after`, and priority are
honored, cycles are rejected before registration, and resources installed by a
failed batch are rolled back in reverse dependency order.

```js
const plan = colors.runtime.plugins.plan([
  { plugin: auditPlugin, name: 'audit', before: ['dashboard'] },
  { plugin: dashboardPlugin, name: 'dashboard', requires: ['audit'] },
]);

await colors.runtime.plugins.useAll(plan.entries.map(({ name }) =>
  name === 'audit' ? auditPlugin : dashboardPlugin
));
```
