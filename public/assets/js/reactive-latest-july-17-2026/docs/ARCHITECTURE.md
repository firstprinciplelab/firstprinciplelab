# Architecture

```text
ReactiveRuntime
├── RuntimeScope / DisposableStack / AbortScope
├── Scheduler
├── Reactivity graph
├── AssetManager / AssetGraph / HeadManager
├── EnterpriseRouter / NavigationTransaction
├── Components / Pages / Directives
├── Renderer / MorphCoordinator / Blade
├── Data / Cache / Persistence / OfflineQueue
├── LiveRuntime / LiveConnection / PatchCoordinator
├── SSR / Hydration
├── Security
└── Metrics / Health / Diagnostics / Plugins
```

The runtime is the ownership boundary. Every operation that can outlive one synchronous call belongs to a scope or manager with an explicit close path. Navigation and asset changes are transactional, so stale asynchronous work cannot commit after a newer navigation takes ownership.

The original source layout is retained for compatibility. New canonical subsystems are additive and are exposed through package export maps. Existing physical imports continue to resolve while applications migrate to intentional public subpaths.
