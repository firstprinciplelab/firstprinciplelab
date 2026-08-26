'use strict';

// src/cache/ttl/timing-wheel.js
//
// Two-level timing wheel:
// - Level 0 (near wheel): tickMs resolution, wheelSize slots  => span0 = tickMs * wheelSize
// - Level 1 (overflow):   span0 resolution, overflowSize slots => span1 = span0 * overflowSize
//
// schedule() is O(1) and returns:
// - true  => tracked by wheel (or immediately enqueued for expiry)
// - false => TTL is beyond span1 (caller can fall back to heap)
//
// Drain is budgeted (budgetMs + maxPerTick) and yields via setImmediate.

import { performance } from 'node:perf_hooks';

function isFiniteNumber(n) {
  return typeof n === 'number' && Number.isFinite(n);
}

function clampInt(v, def, min, max) {
  if (!isFiniteNumber(v)) return def;
  const n = Math.trunc(v);
  if (n < min) return min;
  if (n > max) return max;
  return n;
}

export class TimingWheelTTL {
  /**
   * @param {Object} options
   * @param {number} [options.tickMs=100] - tick resolution (expiry can be up to ~tickMs late)
   * @param {number} [options.wheelSize=1024] - near wheel slots
   * @param {number} [options.overflowSize=4096] - overflow wheel slots
   * @param {number} [options.budgetMs=4] - max ms per drain batch (prevents event-loop blocking)
   * 
   * 
   * @param {number} [options.maxPerTick=1000] - max nodes processed per drain batch
   * @param {number} [options.poolMax=16384] - object pool cap (GC pressure reduction)
   * @param {number} [options.poolPrealloc=0] - preallocate pool nodes (startup alloc, fewer runtime allocations)
   * @param {number} [options.cascadeBurst=64] - max nodes to cascade per drain burst (overflow -> near)
   * @param {number} [options.expireBurst=32] - max nodes to expire per drain burst (near slot)

   * @param {(key:any, expectedExpiryMs:number)=>void} [options.onExpire]

   * @param {(err:Error, key:any)=>void} [options.onError]
   */
  constructor(options = {}) {
    this.tickMs = clampInt(options.tickMs, 100, 1, 60_000);

    // keep wheel sizes sane (avoid accidental huge allocations)
    this.wheelSize = clampInt(options.wheelSize ?? options.slots ?? options.nearSlots, 1024, 32, 262_144);
    this.overflowSize = clampInt(options.overflowSize ?? options.farSlots ?? options.overflowSlots, 4096, 32, 262_144);

    this.budgetMs = clampInt(options.budgetMs, 4, 1, 100);
    this.maxPerTick = clampInt(options.maxPerTick, 1000, 1, 10_000_000);
    this.catchUpMaxTicks = clampInt(options.catchUpMaxTicks, 256, 1, 1_000_000);
    this.autoUnref = options.autoUnref !== false;

    // burst limits (higher throughput under massive fan-in without blowing the drain budget)
    this.cascadeBurst = clampInt(
      options.cascadeBurst ?? options.burstCascade ?? options.drainBurst ?? options.burst,
      64,
      1,
      1_000_000
    );
    this.expireBurst = clampInt(
      options.expireBurst ?? options.burstExpire ?? options.drainBurst ?? options.burst,
      32,
      1,
      1_000_000
    );


        this.poolMax = clampInt(options.poolMax, 16_384, 0, 1_000_000);
    this.poolPrealloc = clampInt(options.poolPrealloc ?? options.prealloc ?? 0, 0, 0, this.poolMax);

    this.onExpire = (typeof options.onExpire === 'function') ? options.onExpire : null;
    this.onError = (typeof options.onError === 'function') ? options.onError : null;
    this.onOverflow = (typeof options.onOverflow === 'function') ? options.onOverflow : null;
    this.clock = options.clock && typeof options.clock.now === 'function' ? options.clock : Date;

    this.span0 = this.tickMs * this.wheelSize;
    this.span1 = this.span0 * this.overflowSize;

    // slot lists (doubly linked) for O(1) attach/detach
    this._h0 = new Array(this.wheelSize).fill(null);
    this._t0 = new Array(this.wheelSize).fill(null);

    this._h1 = new Array(this.overflowSize).fill(null);
    this._t1 = new Array(this.overflowSize).fill(null);

    // unified lookup (removes level-branching in hot path)
    this._H = [this._h0, this._h1];
    this._T = [this._t0, this._t1];

    // power-of-two modulo fast path (safe: indices stay < 2^31 here)
    this._mask0 = ((this.wheelSize & (this.wheelSize - 1)) === 0) ? (this.wheelSize - 1) : 0;
    this._mask1 = ((this.overflowSize & (this.overflowSize - 1)) === 0) ? (this.overflowSize - 1) : 0;

    // key -> node
    this._nodes = new Map();

    // recycled nodes: intrusive freelist (node.free -> next)
    this._free = null;
    this._poolSize = 0;

    if (this.poolPrealloc > 0) {
      for (let i = 0; i < this.poolPrealloc; i++) {
        const n = this._newNode();
        n.free = this._free;
        this._free = n;
      }
      this._poolSize = this.poolPrealloc;
    }

    // cursors
    this._c0 = 0;
    this._c1 = 0;

    // timer + drain state
    this._running = false;
    this._draining = false;
    this._timer = null;
    this._nextAt = 0;

    this._drainSlot0 = -1;
    this._drainSlot1 = -1;
    this._pendingTicks = 0;

    // Immediately-due expirations are coalesced into one bounded drain instead
    // of allocating one microtask per key under fan-in.
    this._dueQueue = [];
    this._dueCursor = 0;
    this._dueIndex = new Map();

    // avoid per-yield/per-tick allocations
    this._drainScheduled = false;
    this._timerCb = () => {
      this._timer = null;
      this._onTick();
    };
    this._drainCb = () => {
      this._drainScheduled = false;
      this._drain();
    };

    // tiny stats (optional introspection)
    this._stats = {
      ticks: 0,
      scheduled: 0,
      rescheduled: 0,
      expired: 0,
      removed: 0,
      overflows: 0,
      cascades: 0,

      yields: 0,
      poolHits: 0,
      poolMisses: 0,
      dueQueued: 0,
      catchUpTicks: 0,
      maxCatchUpTicks: 0,
      schedulerLatenessMs: 0,
      overflowTransfers: 0,
    };

  }

  maxDelayMs() {
    return this.span1;
  }

  size() {
    return this._nodes.size + this._dueIndex.size;
  }

     stats() {
    return {
      ...this._stats,
      size: this._nodes.size,
      poolSize: this._poolSize,
      tickMs: this.tickMs,
      wheelSize: this.wheelSize,
      overflowSize: this.overflowSize,
      span0: this.span0,
      span1: this.span1,
      cascadeBurst: this.cascadeBurst,
      expireBurst: this.expireBurst,
      catchUpMaxTicks: this.catchUpMaxTicks,
      dueQueue: this._dueIndex.size,
      pendingTicks: this._pendingTicks,
    };
  }



  /**
   * Schedule (or reschedule) a key for expiry.
   * @returns {boolean} true => tracked by wheel, false => beyond wheel horizon (caller should fallback)
   */
  schedule(key, expiryMs) {
    if (!expiryMs || expiryMs <= 0) return true;

    const now = this._now();

    // Already due: coalesce into one budgeted due queue. This avoids microtask
    // starvation when many keys are scheduled after their deadline.
    if (expiryMs <= now) {
      this.unschedule(key);
      this._enqueueDue(key, expiryMs);
      this._ensureRunning();
      if (!this._draining && !this._drainScheduled) {
        this._drainScheduled = true;
        setImmediate(this._drainCb).unref?.();
      }
      return true;
    }

    // Reschedule: detach existing node
    let node = this._nodes.get(key);
    if (node) {
      this._detach(node);
      this._stats.rescheduled++;
    } else {
      node = this._acquireNode(key);
    }

    node.key = key;
    node.expiry = expiryMs;

    const placed = this._place(node, now);
    if (!placed) {
      // beyond span1: caller falls back to heap
      this._nodes.delete(key);
      this._releaseNode(node);
      this._stats.overflows++;
      this._maybeStop();
      return false;
    }

    this._nodes.set(key, node);
    this._stats.scheduled++;

    this._ensureRunning();
    return true;
  }

  unschedule(key) {
    const node = this._nodes.get(key);
    if (!node) {
      const due = this._dueIndex.get(key);
      if (!due) return false;
      due.cancelled = true;
      this._dueIndex.delete(key);
      this._stats.removed++;
      this._maybeStop();
      return true;
    }

    this._detach(node);
    this._nodes.delete(key);
    this._releaseNode(node);
    this._stats.removed++;

    this._maybeStop();
    return true;
  }

  clear() {
    this.stop();

    // detach all nodes quickly (iterate map, no slot scanning)
       for (const node of this._nodes.values()) {
      this._releaseNode(node);
    }

    this._nodes.clear();

    // reset slot heads/tails (O(n), only on explicit clear)
    this._h0.fill(null); this._t0.fill(null);
    this._h1.fill(null); this._t1.fill(null);

    this._c0 = 0;
    this._c1 = 0;
    this._drainSlot0 = -1;
    this._drainSlot1 = -1;
    this._pendingTicks = 0;
    this._dueQueue.length = 0;
    this._dueCursor = 0;
    this._dueIndex.clear();
  }

   stop() {
    this._running = false;
    this._draining = false;
    this._drainScheduled = false;

    if (this._timer) {
      clearTimeout(this._timer);
      this._timer = null;
    }
  }


  ref() { this.autoUnref = false; this._timer?.ref?.(); return this; }

  unref() { this.autoUnref = true; this._timer?.unref?.(); return this; }

  close() {
    this.clear();
  }

  // ===========================================================================
  // Internals
  // ===========================================================================

   _newNode() {
    // keep a stable shape for V8 (and for pool reuse)
    return {
      key: null,
      expiry: 0,
      level: 0,
      slot: 0,
      prev: null,
      next: null,
      free: null, // freelist pointer
    };
  }

  _acquireNode(key) {
    let node = this._free;

    if (node) {
      this._free = node.free;
      node.free = null;
      this._poolSize--;
      this._stats.poolHits++;
    } else {
      node = this._newNode();
      this._stats.poolMisses++;
    }

    node.key = key;
    node.expiry = 0;
    node.level = 0;
    node.slot = 0;
    node.prev = null;
    node.next = null;
    return node;
  }

  _releaseNode(node) {
    if (this.poolMax === 0) return;
    if (this._poolSize >= this.poolMax) return;

    node.key = null;
    node.expiry = 0;
    node.level = 0;
    node.slot = 0;
    node.prev = null;
    node.next = null;

    node.free = this._free;
    this._free = node;
    this._poolSize++;
  }


  _now() { return Number(this.clock.now()); }

  _enqueueDue(key, expiry) {
    const prior = this._dueIndex.get(key);
    if (prior) prior.cancelled = true;
    const entry = { key, expiry, cancelled: false };
    this._dueIndex.set(key, entry);
    this._dueQueue.push(entry);
    this._stats.dueQueued++;
  }

  _overflow(node, reason = 'horizon') {
    const key = node.key;
    const expiry = node.expiry;
    this._nodes.delete(key);
    this._releaseNode(node);
    this._stats.overflows++;
    this._stats.overflowTransfers++;
    try { this.onOverflow?.(key, expiry, reason); } catch (error) { this._handleError(error, key); }
  }

  _handleError(err, key) {
    try {
      if (this.onError) this.onError(err, key);
    } catch {
      // never throw from scheduler
    }
  }

  _ensureRunning() {
    if (this._running) return;
    this._running = true;
    this._nextAt = performance.now() + this.tickMs;
    this._armTimer(this.tickMs);
  }

  _maybeStop() {
    if (this._nodes.size === 0 && this._dueIndex.size === 0 && this._running && !this._draining) {
      this.stop();
    }
  }

   _armTimer(delayMs) {
    if (!this._running) return;
    if (this._timer) return;

    this._timer = setTimeout(this._timerCb, delayMs);

    if (this.autoUnref && this._timer.unref) this._timer.unref();
  }


  _scheduleNextTick() {
    if (!this._running || this._timer) return;
    const delay = Math.max(0, this._nextAt - performance.now());
    this._armTimer(delay);
  }

  _onTick() {
    if (!this._running) return;

    if (this._nodes.size === 0 && this._dueIndex.size === 0) {
      this.stop();
      return;
    }

    const nowMono = performance.now();
    const lateness = Math.max(0, nowMono - this._nextAt);
    const elapsedTicks = Math.max(1, 1 + Math.floor(lateness / this.tickMs));
    const dueTicks = Math.min(elapsedTicks, this.catchUpMaxTicks);
    this._stats.schedulerLatenessMs = Math.max(this._stats.schedulerLatenessMs, lateness);
    this._stats.catchUpTicks += Math.max(0, dueTicks - 1);
    this._stats.maxCatchUpTicks = Math.max(this._stats.maxCatchUpTicks, dueTicks);
    this._nextAt += dueTicks * this.tickMs;
    this._pendingTicks += dueTicks;
    this._draining = true;
    this._drain();
  }

  _advanceTick() {
    if (this._pendingTicks <= 0) return false;
    this._pendingTicks--;
    this._stats.ticks++;
    this._c0 = this._mask0 ? ((this._c0 + 1) & this._mask0) : ((this._c0 + 1) % this.wheelSize);
    this._drainSlot0 = this._c0;
    if (this._c0 === 0) {
      this._c1 = this._mask1 ? ((this._c1 + 1) & this._mask1) : ((this._c1 + 1) % this.overflowSize);
      this._drainSlot1 = this._c1;
    } else this._drainSlot1 = -1;
    return true;
  }

  _drain() {
    if (!this._running) {
      this._draining = false;
      return;
    }

    const deadline = performance.now() + this.budgetMs;
    let processed = 0;

    // hot locals (cuts repeated property lookups in the tight loops)
    const H0 = this._H[0];
    const T0 = this._T[0];
    const H1 = this._H[1];
    const T1 = this._T[1];
    const nodes = this._nodes;
    const stats = this._stats;
    const onExpire = this.onExpire;

    while (processed < this.maxPerTick && performance.now() < deadline) {
      const now = this._now();

      // 0) coalesced immediately-due entries.
      while (this._dueCursor < this._dueQueue.length && processed < this.maxPerTick && performance.now() < deadline) {
        const due = this._dueQueue[this._dueCursor++];
        if (!due || due.cancelled || this._dueIndex.get(due.key) !== due) continue;
        this._dueIndex.delete(due.key);
        processed++;
        if (onExpire) {
          try { onExpire(due.key, due.expiry); }
          catch (err) { this._handleError(err, due.key); }
        }
      }
      if (this._dueCursor >= this._dueQueue.length) {
        this._dueQueue.length = 0;
        this._dueCursor = 0;
      } else if (this._dueCursor >= 1_024 && this._dueCursor * 2 >= this._dueQueue.length) {
        this._dueQueue = this._dueQueue.slice(this._dueCursor);
        this._dueCursor = 0;
      }
      if (processed >= this.maxPerTick || performance.now() >= deadline) break;

      // Begin or continue the next elapsed tick. Multiple empty slots can be
      // caught up inside one budgeted drain after an event-loop stall.
      if (this._drainSlot0 < 0 && this._drainSlot1 < 0) {
        if (this._pendingTicks > 0) { this._advanceTick(); continue; }
        break;
      }

      // 1) cascade (overflow -> near) in cache-friendly bursts
      if (this._drainSlot1 >= 0) {
        const slot = this._drainSlot1;
        const head = H1[slot];

        if (!head) {
          // cascade slot drained
          this._drainSlot1 = -1;
          continue;
        }

        // Detach a short chain from the head (single head update), then drain it locally.
        let chainHead = head;
        let chainTail = head;
        let count = 1;

        const limit = Math.min(this.cascadeBurst, this.maxPerTick - processed);
        while (count < limit && chainTail.next) {
          chainTail = chainTail.next;
          count++;
        }

        const rest = chainTail.next;
        H1[slot] = rest;
        if (rest) rest.prev = null;
        else T1[slot] = null;
        chainTail.next = null;

        // Drain chain
        let node = chainHead;
        while (node) {
          const next = node.next;

          stats.cascades++;
          const placed = this._place(node, now);
          if (!placed) this._overflow(node, 'cascade-horizon');

          node = next;
        }

        processed += count;
        continue;
      }

      // 2) expire near slot (also burst-drained to reduce pointer chasing)
      if (this._drainSlot0 >= 0) {
        const slot = this._drainSlot0;
        const head = H0[slot];

        if (!head) {
          // expire slot drained
          this._drainSlot0 = -1;
          continue;
        }

        let chainHead = head;
        let chainTail = head;
        let count = 1;

        const limit = Math.min(this.expireBurst, this.maxPerTick - processed);
        while (count < limit && chainTail.next) {
          chainTail = chainTail.next;
          count++;
        }

        const rest = chainTail.next;
        H0[slot] = rest;
        if (rest) rest.prev = null;
        else T0[slot] = null;
        chainTail.next = null;

        let node = chainHead;
        while (node) {
          const next = node.next;
          const key = node.key;
          const expiry = node.expiry;

          if (expiry <= now) {
            nodes.delete(key);
            this._releaseNode(node);

            stats.expired++;
            if (onExpire) {
              try { onExpire(key, expiry); }
              catch (err) { this._handleError(err, key); }
            }
          } else {
            // Not due (rare); push forward.
            const placed = this._place(node, now);
            if (!placed) this._overflow(node, 'near-horizon');
          }

          node = next;
        }

        processed += count;
        continue;
      }

      break;
    }

    const hasCascadeWork = (this._drainSlot1 >= 0 && H1[this._drainSlot1]);
    const hasExpireWork = (this._drainSlot0 >= 0 && H0[this._drainSlot0]);
    const hasDueWork = this._dueCursor < this._dueQueue.length;
    const hasCatchUpWork = this._pendingTicks > 0;

    if (hasCascadeWork || hasExpireWork || hasDueWork || hasCatchUpWork) {
      if (!this._drainScheduled) {
        this._drainScheduled = true;
        stats.yields++;
        const immediate = setImmediate(this._drainCb);
        if (this.autoUnref) immediate.unref?.();
      }
      return;
    }

    // done with this tick
    this._draining = false;

    if (nodes.size === 0 && this._dueIndex.size === 0) {
      this.stop();
      return;
    }

    this._scheduleNextTick();
  }

  _place(node, now) {
    const delta = node.expiry - now;

    if (delta <= 0) {
      // Due: place into "next near slot" to avoid tight loops.
      const slot = this._mask0
        ? ((this._c0 + 1) & this._mask0)
        : ((this._c0 + 1) % this.wheelSize);

      node.level = 0;
      node.slot = slot;
      this._attach(0, slot, node);
      return true;
    }

    if (delta < this.span0) {
      const ticks = Math.ceil(delta / this.tickMs); // >= 1
      const slot = this._mask0
        ? ((this._c0 + ticks) & this._mask0)
        : ((this._c0 + ticks) % this.wheelSize);

      node.level = 0;
      node.slot = slot;
      this._attach(0, slot, node);
      return true;
    }

    if (delta < this.span1) {
      const ticks = Math.ceil(delta / this.span0); // >= 1
      const slot = this._mask1
        ? ((this._c1 + ticks) & this._mask1)
        : ((this._c1 + ticks) % this.overflowSize);

      node.level = 1;
      node.slot = slot;
      this._attach(1, slot, node);
      return true;
    }

    return false;
  }

  _attach(level, slot, node) {
    const H = this._H[level];
    const T = this._T[level];

    const tail = T[slot];
    node.prev = tail;
    node.next = null;

    if (tail) tail.next = node;
    else H[slot] = node;

    T[slot] = node;
  }

  _shift(level, slot) {
    const H = this._H[level];
    const T = this._T[level];

    const head = H[slot];
    if (!head) return null;

    const next = head.next;

    H[slot] = next;
    if (next) next.prev = null;
    else T[slot] = null;

    // no pointer clearing here: either _place() overwrites prev/next, or _releaseNode() zeros them
    return head;
  }

  _detach(node) {
    const level = node.level;
    const slot = node.slot;

    const prev = node.prev;
    const next = node.next;

    const H = this._H[level];
    const T = this._T[level];

    if (prev) prev.next = next;
    else H[slot] = next;

    if (next) next.prev = prev;
    else T[slot] = prev;

    // no pointer clearing here: _attach() overwrites, _releaseNode() zeros
  }

}
