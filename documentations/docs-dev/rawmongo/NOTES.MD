
### Context

You are expanding **RawMongo**—a *zero‑dependency*, natively built MongoDB driver/ORM that already offers a more fluent API than the official MongoDB Node.js driver. RawMongo lives inside the broader **RawNode** ecosystem (also strictly zero‑dependency).

### Objective

Design and implement a **Model** class/module that follows the *Active Record* pattern and **eliminates the long‑standing pain‑points found in ORMs such as Mongoose, Prisma, TypeORM, etc.**

### Success criteria

| Domain                     | Requirement                                                                                                                                                                                                                        |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **API ergonomics**         | *Fluent, chainable, expressive.* Should feel as natural as RawMongo’s `Mongo`, `Collection`, and `QueryBuilder` classes.                                                                                                           |
| **Developer experience**   | *Low cognitive load.* CRUD in one line, intuitive relationship declarations, auto‑completion friendly.                                                                                                                             |
| **Feature depth**          | Optional but first‑class: • relationships (1‑1, 1‑N, N‑N) • scopes / query helpers • lifecycle hooks • validation • soft deletes • pagination • transactions • virtual fields • indexing helpers.                                  |
| **Performance**            | Non‑blocking, minimal abstraction overhead, avoids extra allocations; leverages RawMongo’s streaming cursors and connection pooling. Must benchmark faster (or on par) with direct RawMongo calls plus <2 µs method‑call overhead. |
| **Flexibility**            | Embedding and referencing both supported; no rigid schema enforcement; graceful opt‑out to vanilla RawMongo.                                                                                                                       |
| **Zero dependencies**      | Pure Node.js—no npm packages.                                                                                                                                                                                                      |
| **RawNode‑native**         | Built only on existing RawMongo primitives (`MongoClient`, `Database`, `Collection`, `QueryBuilder`).                                                                                                                              |
| **Extensibility**          | Clean plugin surface for future modules (auth, cache, audit, etc.).                                                                                                                                                                |
| **Backward compatibility** | Must not break existing RawMongo APIs.                                                                                                                                                                                             |

### Deliverables

1. **High‑level architecture diagram** (textual description is fine).
2. **Public API specification** with method signatures and usage examples.
3. **Internal class skeleton** highlighting key private helpers.
4. **Concurrency & resource‑management strategy** (event‑loop safety, connection reuse, back‑pressure handling).
5. **Performance test plan** with metrics to prove non‑blocking behavior.
6. **Migration guide** for current RawMongo users.

### Constraints & style guidelines

* Adhere to RawNode’s coding standards: no method/property referenced before explicit declaration, no removal of existing functionality, `_handleResponse` must never become `async`, preserve `if (this.connected === false)` style, etc.
* Mark any new or modified code clearly; do **not** paste entire classes unless necessary.
* Provide final, production‑ready solutions—not partial examples.

NOTE: When refactoring or modifying code in a class, method, or function, explicitly show where changes start and end by pointing to the exact line of code where modifications begin.

