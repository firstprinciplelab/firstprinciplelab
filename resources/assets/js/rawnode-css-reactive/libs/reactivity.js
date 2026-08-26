"use strict";

// resources/assets/js/rawnode-css-reactive/libs/rawnode.js
/**
 * RawNode-CSS-Reactive
 * ----------------
 *  * The "Fine-Grained" Engine.
 *  * Now supports Lifecycle Hooks (onCleanup, onMount).
 */
// Zero-dep, fine-grained reactivity with a cooperative, priority-aware scheduler.
// Build-free: ESM exports below; IIFE/UMD wrapper follows at end.
// Updated regions are marked "UPDATED".


const _GLOBAL_SIGNAL_REGISTRY = new Map();
// ───────────────────────────────────────────────────────────────────────────────
// Small env shims
// ───────────────────────────────────────────────────────────────────────────────
const _g = typeof globalThis !== "undefined" ? globalThis : typeof window !== "undefined" ? window : typeof global !== "undefined" ? global : {};
const _raf = typeof _g.requestAnimationFrame === "function" ? _g.requestAnimationFrame.bind(_g) : (fn) => setTimeout(fn, 0);
const _ric = typeof _g.requestIdleCallback === "function" ? _g.requestIdleCallback.bind(_g) : null;
const _now = typeof _g.performance !== "undefined" && _g.performance && typeof _g.performance.now === "function" ? () => _g.performance.now() : () => Date.now();

const qMicro =
    typeof queueMicrotask === "function"
        ? queueMicrotask
        : (fn) =>
              Promise.resolve()
                  .then(fn)
                  .catch(() => {});

// ───────────────────────────────────────────────────────────────────────────────
// UPDATED: Plugin bus
// ───────────────────────────────────────────────────────────────────────────────
const _plugins = new Set();
function _call(hook, payload) {
    _plugins.forEach((p) => {
        try {
            if (typeof p[hook] === "function") p[hook](payload);
        } catch (e) {
            // plugin errors must never break the runtime
            // allow plugin to report via its own onError if any
            try {
                if (typeof p.onError === "function") p.onError(e, { hook, payload });
            } catch {}
        }
    });
}
export function install(plugin) {
    if (!plugin || typeof plugin !== "function") return () => {};
    let api = Object.freeze({
        onSignalCreate: null,
        onSignalSet: null,
        onEffectSchedule: null,
        onEffectRun: null,
        onEffectDispose: null,
        onComputeStart: null,
        onComputeEnd: null,
        onError: null,
        onIdle: null,
    });
    try {
        const ret = plugin(api) || null;
        // accept object plugins too
        if (ret && typeof ret === "object") _plugins.add(ret);
        else _plugins.add(api);
    } catch (e) {
        /* swallow */
    }
    return () => {
        _plugins.delete(api);
    };
}

// ───────────────────────────────────────────────────────────────────────────────
// UPDATED: Priorities & scheduler
// ───────────────────────────────────────────────────────────────────────────────
const P_HIGH = 0,
    P_NORMAL = 1,
    P_LOW = 2;

/** Tunables (kept small for tiny footprint; adapt at runtime if needed). */
const SCHED = {
    sliceBudgetMs: 7, // target time per slice (normal/low)
    maxRunsPerSlice: 250, // back-pressure guard
    agingMs: 40, // bump priority if task waited too long
};

let _laneQueues = [new Set(), new Set(), new Set()]; // high/normal/low
let _flushScheduled = false;
let _flushing = false;
let _lastIdleAt = 0;
let _pendingIdleNotify = false;

function scheduleTask(task, prio) {
    const lane = prio === "high" ? P_HIGH : prio === "low" ? P_LOW : P_NORMAL;
    const q = _laneQueues[lane];
    if (q.has(task) === false) {
        task._queuedAt = _now();
        task._lane = lane;
        q.add(task);
        _call("onEffectSchedule", { task, lane });
    }
    if (_flushScheduled === false) {
        _flushScheduled = true;
        qMicro(flushLoop);
    }
}

function runOne(task) {
    // task is an EffectNode runner
    try {
        task();
    } catch (e) {
        handleError(e, { phase: "run", task });
    }
}

function moreWork() {
    return _laneQueues[0].size + _laneQueues[1].size + _laneQueues[2].size;
}

function takeFromLane(lane) {
    // Sets preserve insertion order; take first
    const q = _laneQueues[lane];
    const it = q.values().next();
    if (it.done) return null;
    const t = it.value;
    q.delete(t);
    return t;
}

function flushLoop() {
    if (_flushing === true) return; // re-entrancy guard
    _flushing = true;
    _flushScheduled = false;

    try {
        let runs = 0;
        while (moreWork() > 0) {
            const start = _now();

            // 1) Always drain HIGH without budget (but bounded by maxRunsPerSlice to avoid starvation).
            let drainedHigh = 0;
            while (_laneQueues[P_HIGH].size > 0 && drainedHigh < SCHED.maxRunsPerSlice) {
                const t = takeFromLane(P_HIGH);
                if (t) runOne(t);
                drainedHigh++;
                runs++;
            }
            if (moreWork() === 0) break;

            // 2) NORMAL with time budget
            let deadline = start + SCHED.sliceBudgetMs;
            while (_laneQueues[P_NORMAL].size > 0 && runs < SCHED.maxRunsPerSlice && _now() < deadline) {
                const t = takeFromLane(P_NORMAL) || null;
                if (!t) break;
                // aging: promote if waited too long
                if (_now() - (t._queuedAt || 0) > SCHED.agingMs) {
                    // run now (already in hand)
                }
                runOne(t);
                runs++;
            }
            if (moreWork() === 0) break;

            // 3) LOW only when time remains; else yield
            deadline = start + SCHED.sliceBudgetMs;
            while (_laneQueues[P_LOW].size > 0 && runs < SCHED.maxRunsPerSlice && _now() < deadline) {
                const t = takeFromLane(P_LOW) || null;
                if (!t) break;
                runOne(t);
                runs++;
            }

            // Yield to frame/idle
            if (moreWork() > 0) {
                // Use rAF when present; else a micro-yield to avoid long tasks.
                if (_ric) {
                    _ric(
                        () => {
                            qMicro(flushLoop);
                        },
                        { timeout: 16 }
                    );
                } else {
                    _raf(() => {
                        qMicro(flushLoop);
                    });
                }
                return; // exit this slice
            }
        }
    } finally {
        _flushing = false;
        // When empty, inform plugins once per idle period
        if (moreWork() === 0) {
            const now = _now();
            if (_pendingIdleNotify === false || now - _lastIdleAt > 8) {
                _lastIdleAt = now;
                _pendingIdleNotify = true;
                qMicro(() => {
                    _pendingIdleNotify = false;
                    _call("onIdle", { at: Date.now() });
                });
            }
        }
    }
}

// ───────────────────────────────────────────────────────────────────────────────
// UPDATED: Graph nodes & tracking
// ───────────────────────────────────────────────────────────────────────────────
let CURRENT = null; // current consumer (EffectNode | ComputedNode)
const STACK = []; // consumer stack
let TRACKING = true; // for untrack/peek
let BATCH = 0; // batch depth
let TRANSITIONS = 0; // transition depth (low lane routing)

// Dev graph (weak to keep memory safe)
const ALL_SIGNALS = new WeakSet();
const ALL_COMPUTEDS = new WeakSet();
const ALL_EFFECTS = new WeakSet();

function pushConsumer(node) {
    STACK.push(node);
    CURRENT = node;
}
function popConsumer() {
    STACK.pop();
    CURRENT = STACK.length ? STACK[STACK.length - 1] : null;
}

function defaultEquals(a, b) {
    return a === b;
}

// Shared error funnel
function handleError(err, info) {
    try {
        _call("onError", err, info || {});
    } catch {}
    if (info && typeof info.onError === "function") {
        try {
            info.onError(err);
            return;
        } catch {}
    }
    // last resort: console
    try {
        console.error("[rawnode-reactive] error", err);
    } catch {}
}

// ───────────────────────────────────────────────────────────────────────────────
// UPDATED: signal()
// ───────────────────────────────────────────────────────────────────────────────
export function signal(initial, opts) {
    const eq = opts && typeof opts.equals === "function" ? opts.equals : defaultEquals;
    const node = {
        kind: "signal",
        name: (opts && opts.name) || undefined,
        value: initial,
        subs: new Set(), // Set<EffectNode|ComputedNode>
        equals: eq,
    };
    ALL_SIGNALS.add(node);

    if (opts && opts.name && typeof opts.name === "string") {
        _GLOBAL_SIGNAL_REGISTRY.set(opts.name, read);
    }

    function read() {
        if (TRACKING === true && CURRENT !== null) {
            // link current consumer to this signal
            node.subs.add(CURRENT);
            //CURRENT._deps.add(node.subs);
            (CURRENT._deps ? CURRENT._deps : CURRENT._sources).add(node.subs);
        }
        return node.value;
    }
    read.set = function set(next) {
        const n = typeof next === "function" ? next(node.value) : next;
        if (node.equals(n, node.value) === true) return;
        node.value = n;
        _call("onSignalSet", { node, next: n });

        // notify dependents once
        if (BATCH > 0) {
            // Mark dependents to be scheduled after batch exit
            node.subs.forEach((eff) => {
                eff._needsSchedule = true;
            });
            return;
        }
        node.subs.forEach((sub) => {
            // Computed nodes mark dirty + fanout; Effect nodes schedule
            if (sub._isComputed === true) {
                sub._dirty = true;
                // notify its own subscribers (effects or computeds)
                sub._subs.forEach((d) => {
                    d._needsSchedule = true;
                });
            } else {
                sub._needsSchedule = true;
            }
            scheduleNodeIfNeeded(sub);
        });
    };

    _call("onSignalCreate", { node });
    return read;
}

function scheduleNodeIfNeeded(node) {
    if (node._isComputed === true) {
        // Computed doesn't schedule itself; its dependents do
        node._subs.forEach((d) => {
            if (d === node) return; // safety: never schedule self
            if (d._scheduled !== true && d._needsSchedule === true) {
                d._needsSchedule = false;
                d._scheduled = true;
                const pr = d._priority || "normal";
                scheduleTask(d._runner, pr);
            }
        });
    } else {
        // Effect
        if (node._scheduled !== true && node._needsSchedule === true) {
            node._needsSchedule = false;
            node._scheduled = true;
            const pr = node._priority || "normal";
            scheduleTask(node._runner, pr);
        }
    }
}

// ───────────────────────────────────────────────────────────────────────────────
// UPDATED: effect()
// ───────────────────────────────────────────────────────────────────────────────
export function effect(fn, deps, opts) {
    const node = {
        kind: "effect",
        name: (opts && opts.name) || undefined,
        _deps: new Set(), // Set<Set<Consumer>>
        _cleanup: null,
        _scheduled: false,
        _needsSchedule: false,
        _priority: (opts && opts.priority) || (TRANSITIONS > 0 ? "low" : "normal"),
        _sync: !!(opts && opts.sync === true),
        _runner: run,
    };
    ALL_EFFECTS.add(node);

    function cleanup() {
        const c = node._cleanup;
        if (c) {
            node._cleanup = null;
            try {
                c();
            } catch {}
        }
    }
    function unsubscribe() {
        node._deps.forEach((depSet) => {
            try {
                depSet.delete(node);
            } catch {}
        });
        node._deps.clear();
    }

    function run() {
        node._scheduled = false;
        cleanup();
        unsubscribe();
        pushConsumer(node);
        try {
        // UPDATED: profiler tap – tells plugins an effect is about to run
        _call("onEffectRun", { node });
            const ret = typeof fn === "function" ? fn() : undefined;
            if (typeof ret === "function") node._cleanup = ret;
        } catch (e) {
            handleError(e, { phase: "effect", onError: opts && opts.onError });
        } finally {
            popConsumer();
        }
    }

    if (Array.isArray(deps) && deps.length > 0) {
        // static deps: subscribe once
        deps.forEach((d) => {
            if (typeof d === "function" && d.set == null) {
                // computed-like getter: read once to register
                pushConsumer(node);
                try {
                    d();
                } finally {
                    popConsumer();
                }
            } else if (typeof d === "function" && d.set) {
                // signal: reading registers
                pushConsumer(node);
                try {
                    d();
                } finally {
                    popConsumer();
                }
            }
        });
    }

    if (node._sync === true) {
        // immediate run (synchronous)
        run();
    } else {
        node._scheduled = true;
        scheduleTask(node._runner, node._priority);
    }

    return function dispose() {
        try {
            cleanup();
            unsubscribe();
            _call("onEffectDispose", { node });
        } catch {}
    };
}

// ───────────────────────────────────────────────────────────────────────────────
// UPDATED: computed()
// ───────────────────────────────────────────────────────────────────────────────
export function computed(getter, deps, opts) {
    const node = {
        kind: "computed",
        name: (opts && opts.name) || undefined,
        _isComputed: true,
        _dirty: true,
        _value: undefined,
        _sources: new Set(), // Set<Set<Consumer>>
        _subs: new Set(), // dependents (effects or computeds)
        _keepAlive: !!(opts && opts.keepAlive === true),
    };
    ALL_COMPUTEDS.add(node);
     // Alias to match the consumer contract used by signal/computed read() paths:
  // Effects have `_deps`; computeds track sources in `_sources`.
  // The core assumes CURRENT._deps exists; this alias makes it uniform.
  node._deps = node._sources;

    function unsubscribeSources() {
        node._sources.forEach((s) => {
            try {
                s.delete(node);
            } catch {}
        });
        node._sources.clear();
    }

    function evaluate() {
        if (node._dirty !== true) return;
        unsubscribeSources();
        pushConsumer(node);
        _call("onComputeStart", { node });
        try {
            node._value = getter();
            node._dirty = false;
        } catch (e) {
            handleError(e, { phase: "compute" });
        } finally {
            _call("onComputeEnd", { node });
            popConsumer();
        }
    }

    function read() {
        if (TRACKING === true && CURRENT !== null) {
            node._subs.add(CURRENT);
            //CURRENT._deps.add(node._subs);
            (CURRENT._deps ? CURRENT._deps : CURRENT._sources).add(node._subs);
        }
        // lazily evaluate
        if (node._dirty === true) evaluate();
        return node._value;
    }

    // register static deps if provided (helpful for stable graphs)
    if (Array.isArray(deps) && deps.length > 0) {
        pushConsumer(node);
        try {
            deps.forEach((d) => {
                if (typeof d === "function") d();
            });
        } finally {
            popConsumer();
        }
    }

    // When a source signal/computed changes, they add this node to their dep sets.
    // We, in turn, just mark dirty and fanout scheduling to subscribers:
    node._runner = function markDirtyAndFanout() {
        node._dirty = true;
        node._subs.forEach((d) => {
            d._needsSchedule = true;
            scheduleNodeIfNeeded(d);
        });
    };
	    // Mark so template proxies can safely auto-unwrap computeds without calling arbitrary functions.
    read._isComputed = true;

    return read;
}

// ───────────────────────────────────────────────────────────────────────────────
// UPDATED: memo()
// ───────────────────────────────────────────────────────────────────────────────
export function memo(fn, deps) {
    const val = computed(fn, deps);
    return function read() {
        return val();
    };
}


// ───────────────────────────────────────────────────────────────────────────────
// UPDATED: reactive() (Deep Proxy)
// ───────────────────────────────────────────────────────────────────────────────
const PROXY_SIGS = new WeakMap(); // Target -> Map<Key, Signal>

function getKeySignal(target, key) {
    let map = PROXY_SIGS.get(target);
    if (!map) {
        map = new Map();
        PROXY_SIGS.set(target, map);
    }
    let s = map.get(key);
    if (!s) {
        s = signal(0); // Version counter
        map.set(key, s);
    }
    return s;
}

export function reactive(target) {
    if (typeof target !== 'object' || target === null) return target;
    if (target.__isReactive) return target;

    const handler = {
        get(target, prop, receiver) {
            if (prop === '__isReactive') return true;

            // Track dependency
            if (TRACKING && CURRENT) {
                getKeySignal(target, prop)();
            }

            const val = Reflect.get(target, prop, receiver);

            // Deep wrap
            if (typeof val === 'object' && val !== null) {
                return reactive(val);
            }
            return val;
        },
        set(target, prop, value, receiver) {
            const old = target[prop];
            const res = Reflect.set(target, prop, value, receiver);

            if (old !== value) {
                // Trigger update by bumping version
                const s = getKeySignal(target, prop);
                s.set(v => v + 1);
            }
            return res;
        }
    };

    return new Proxy(target, handler);
}

// ───────────────────────────────────────────────────────────────────────────────
// UPDATED: batching & helpers
// ───────────────────────────────────────────────────────────────────────────────
export function batch(fn) {
    BATCH++;
    try {
        return fn();
    } finally {
        BATCH--;
        if (BATCH === 0) {
            // schedule any dependents marked during the batch
            // Walk current consumers and their deps to schedule queued ones — cheap approach:
            // Effects/computeds set _needsSchedule during writes; scheduling happens lazily on next loop tick.
            qMicro(() => flushLoop());
        }
    }
}

export function onCleanup(fn) {
    if (CURRENT === null || typeof fn !== "function") return;
    const node = CURRENT;
    const prev = node._cleanup;
    node._cleanup = prev
        ? () => {
              try {
                  prev();
              } finally {
                  try {
                      fn();
                  } catch {}
              }
          }
        : fn;
}

export function untrack(fn) {
    const prev = TRACKING;
    TRACKING = false;
    try {
        return fn();
    } finally {
        TRACKING = prev;
    }
}
export function peek(sig) {
    const prev = TRACKING;
    TRACKING = false;
    try {
        return typeof sig === "function" ? sig() : undefined;
    } finally {
        TRACKING = prev;
    }
}

export function startTransition(fn) {
    TRANSITIONS++;
    try {
        return fn();
    } finally {
        TRANSITIONS--;
        // ensure pending low-lane work progresses
        qMicro(flushLoop);
    }
}

// ───────────────────────────────────────────────────────────────────────────────
// Back-compat: createScheduler() (light wrapper around internal scheduler)
// ───────────────────────────────────────────────────────────────────────────────
export function createScheduler() {
    return {
        schedule(fn) {
            // Legacy API: always normal priority
            const t = () => {
                try {
                    fn();
                } catch {}
            };
            scheduleTask(t, "normal");
        },
    };
}

// ───────────────────────────────────────────────────────────────────────────────
// Lifecycle helpers (kept as before for function components)
// ───────────────────────────────────────────────────────────────────────────────
export function createLifecycle() {
    const onMountCbs = [];
    const onUnmountCbs = [];
    const onErrorCbs = [];
    return {
        onMount(fn) {
            onMountCbs.push(fn);
        },
        onUnmount(fn) {
            onUnmountCbs.push(fn);
        },
        onError(fn) {
            onErrorCbs.push(fn);
        },
        _runMount() {
            for (let i = 0; i < onMountCbs.length; i++) {
                try {
                    onMountCbs[i]();
                } catch {}
            }
        },
        _runUnmount() {
            for (let i = 0; i < onUnmountCbs.length; i++) {
                try {
                    onUnmountCbs[i]();
                } catch {}
            }
        },
        _runError(err) {
            for (let i = 0; i < onErrorCbs.length; i++) {
                try {
                    onErrorCbs[i](err);
                } catch {}
            }
        },
    };
}

// ───────────────────────────────────────────────────────────────────────────────
// Context API (kept, plus `useContext` alias)
// ───────────────────────────────────────────────────────────────────────────────
export function createContext(defaultValue) {
    return { _default: defaultValue, _stack: [] };
}
export function provide(ctx, value) {
    if (!ctx || !ctx._stack) return;
    ctx._stack.push(value);
}
export function useContext(ctx) {
    if (!ctx || !ctx._stack) return undefined;
    return ctx._stack.length ? ctx._stack[ctx._stack.length - 1] : ctx._default;
}
// Legacy alias
export const use = useContext;

// ───────────────────────────────────────────────────────────────────────────────
// Dev helpers
// ───────────────────────────────────────────────────────────────────────────────
export function markDirty(nodeLike) {
    // Accept a signal getter or computed getter; poke dependents
    try {
        const n = nodeLike && nodeLike.name != null ? nodeLike : null; // name is optional
        // we cannot reach internals directly without exposing; rely on scheduling loop to pick pending work
        qMicro(flushLoop);
    } catch {}
}
export function inspect(nodeLike) {
    // Best-effort anonymous inspection for devtools
    const info = {};
    try {
        if (typeof nodeLike === "function") {
            // Heuristics: signals have .set; computeds don't
            info.type = nodeLike.set ? "signal" : "computed";
        } else if (nodeLike && nodeLike.kind === "effect") {
            info.type = "effect";
        }
    } catch {}
    return info;
}
export function graphSnapshot() {
    // Note: weak containers prevent strong retention; snapshot is structural only.
    return {
        // cheap counters; detailed graphs would require tracked registries
        approx: "Signals/Computeds/Effects are weak-tracked; use plugins for deep inspection.",
    };
}


export function getActiveSignalsSnapshot() {
  const snap = {};
  for (const [key, sig] of _GLOBAL_SIGNAL_REGISTRY.entries()) {
    try { snap[key] = sig(); } catch {}
  }
  return snap;
}


export function restoreSignals(snapshot) {
  if (!snapshot || typeof snapshot !== "object") return;
  for (const [k, v] of Object.entries(snapshot)) {
    const sig = _GLOBAL_SIGNAL_REGISTRY.get(k);
    if (sig && typeof sig.set === "function") sig.set(v);
  }
}





