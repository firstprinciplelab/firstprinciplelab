# RawNode Live Directives and Modifiers

## Verified directives and aliases

| Behavior | Current aliases |
|---|---|
| Click action | `rn:click`, `rn-click`, `raw-click` |
| Submit action | `rn:submit`, `rn-submit`, `raw-submit` |
| Model synchronization | `rn:model`, `rn-model`, `raw-model` |
| Loading state | `rn:loading`, `rn-loading`, `raw-loading` |
| Polling | `rn:poll`, `rn-poll`, `raw-poll` |
| Visibility/intersection | `rn:visible`, `rn-visible`, `rn:intersect`, `rn-intersect`, `raw-intersect` |
| Ignore marker | `raw-ignore` |

The action parser also binds current event directives generated for supported DOM events in `live.js`; examples use click and submit because those aliases are directly verified and stable in the current source.

## Verified modifiers

Action event modifiers:

```text
stop
prevent
self
once
debounce
throttle
```

Model modifiers:

```text
lazy
defer
```

Intersection modifier:

```text
repeat
```

Loading forms include class and attribute modes through the current loading directive parser.

## Not documented as supported

The current source does not establish Live action semantics for the following modifier names, so the handbook does not present them as supported Live features:

```text
window
document
outside
capture
passive
enter
escape
```

RawNode Reactive may have directives with different capabilities; that does not automatically make them Live directive modifiers.

## Lifecycle requirements

Every listener, poll timer, IntersectionObserver, loading-owned disabled marker, and component index entry must be released when a component is replaced, removed, the page navigates, or the Live engine is destroyed. See `examples/live/06-directives` and `examples/live/31-testing`.
