# Architecture

## Pure core

The style, ANSI, color, text, Unicode, security, theme, and renderer layers do
not write to terminal streams. They transform values and return strings,
structured nodes, or diagnostic records.

## Runtime boundary

`ColorsRuntime` owns configuration, capabilities, metrics, hooks, plugins,
themes, renderers, data sources, aliases, and terminal sessions. Every call to
`Colors.create()` creates a new ownership boundary. This prevents test,
request, tenant, command, or worker state from leaking into another runtime.

## Terminal boundary

`TerminalSession` is the sole modern side-effect boundary. `TerminalWriter`
serializes writes and waits for `drain`; `RenderScheduler` coalesces frames;
`CursorManager` reference-counts cursor ownership; `SignalManager` maintains one
process listener per signal; and `dispose()` restores state and closes every
registered component.

## Structured rendering

`StyledText` stores text, styles, roles, and hyperlinks as nodes. ANSI is
created only by the ANSI renderer. The same tree can produce plain text, HTML,
or tokens without stripping and reparsing nested escape sequences.
