# Terminal runtime

`TerminalSession` is the single owner of terminal side effects. It combines a bounded writer, render scheduler, cursor manager, screen buffer/differ, input manager, optional signal manager, and component registry.

Writes honor Node stream backpressure. Interactive frames can be coalesced so a slow terminal receives the newest state rather than an unbounded queue. Cursor visibility is reference-counted, alternate-screen state is restored during disposal, and registered components are stopped before the writer closes.

Process signal handling is opt-in. RawNode applications should normally call `session.dispose()` from their own teardown lifecycle instead of giving a UI component control of process exit.
