# Compatibility model

RawNode Colors has two cooperating layers:

- The enterprise runtime owns new styling, rendering, themes, plugins, security, metrics, and terminal lifecycle.
- The v1 compatibility layer attaches every historical descriptor that does not conflict with the enterprise API.

Compatibility tests compare property presence and value types against a captured v1 manifest and run behavioral probes at color levels 0–3. New properties are allowed; missing or type-changed v1 properties fail the contract suite.

`Colors.legacy` exposes the historical object directly. The default `compat` profile attaches that surface to the callable root. Set `legacy: false` only for deliberately minimal new runtimes.
