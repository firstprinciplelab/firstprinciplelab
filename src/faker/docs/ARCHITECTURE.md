# Architecture

```text
Application / CLI / Tests
          |
          v
       Faker instance
          |
  +-------+---------+-------------------+------------------+
  |                 |                   |                  |
RandomEngine   DatasetRegistry      Registries         Operations
  |                 |              schema/factory       generate
secure/xoshiro  locale fallback     custom/scenario     iterate
snapshot/fork   tenant overlays     uniqueness          stream/export
  |                 |                   |                  |
  +-----------------+-------------------+------------------+
                              |
                         Domain modules
      name address internet date finance commerce auth content ...
                              |
                    coherent synthetic graphs
```

The `Faker` class is an orchestrator, not a stream subclass and not an HTTP client. Stream behavior lives in `FakerReadable`; persistence lives behind adapters; domain packs are replaceable; random state is per instance; cache and history are bounded; and every bulk path has an asynchronous yielding strategy.


## Contract compilation

`FakerSchema.fromJSONSchema()` compiles supported JSON Schema contracts into immutable field descriptors. The compiled plan is cached on the schema instance, dependency order is topologically sorted once, and generated values are validated before being returned. Unsupported regex features fail with a configuration error so production fixtures cannot drift silently from their contract.

## RawNode lifecycle

`FakerServiceProvider` owns the application singleton, exports registry bindings, forwards operational metadata to RawNode Events, uses RawNode Cache as optional L2 memoization, selects cache/Redis uniqueness adapters from configuration, exposes framework command bindings, and closes the engine during teardown. Isolated tests and workers still create independent instances with `createFaker()`.
