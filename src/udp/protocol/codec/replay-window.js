'use strict';

// src/udp/protocol/codec/replay-window.js
//
// Sliding replay window for uint32 sequence numbers.
// Default window is 64 packets, stored as two u32 bitmasks.
//
// Bit meaning:
// - bit 0 => seq == max
// - bit k => seq == max - k

export class ReplayWindow64 {
  constructor() {
    this.max = -1;     // highest accepted seq (uint32), -1 = unset
    this.maskLo = 0;   // bits 0..31
    this.maskHi = 0;   // bits 32..63
  }

  reset() {
    this.max = -1;
    this.maskLo = 0;
    this.maskHi = 0;
  }

  /**
   * Returns true if the sequence is not too old and not already seen.
   * Does NOT mutate internal state.
   */
  wouldAccept(seq) {
    seq = (seq >>> 0);

    if (this.max < 0) return true;

    const max = (this.max >>> 0);

    if (seq > max) return true;

    const diff = (max - seq) >>> 0;
    if (diff >= 64) return false;

    if (diff < 32) {
      return (((this.maskLo >>> diff) & 1) === 0);
    }
    return (((this.maskHi >>> (diff - 32)) & 1) === 0);
  }

  /**
   * Marks a sequence number as seen and advances the window if needed.
   * Returns true if it was marked, false if it was too old or already seen.
   */
  mark(seq) {
    seq = (seq >>> 0);

    // first mark establishes max
    if (this.max < 0) {
      this.max = seq;
      this.maskLo = 1 >>> 0;
      this.maskHi = 0 >>> 0;
      return true;
    }

    const max = (this.max >>> 0);

    // advance
    if (seq > max) {
      const shift = (seq - max) >>> 0;

      if (shift >= 64) {
        this.maskLo = 1 >>> 0;
        this.maskHi = 0 >>> 0;
      } else if (shift >= 32) {
        // 64-bit left shift by >=32:
        // newHi = oldLo << (shift-32), newLo = 0
        this.maskHi = ((this.maskLo << (shift - 32)) >>> 0);
        this.maskLo = 0 >>> 0;
        // oldHi falls off the 64-bit window
      } else if (shift > 0) {
        const s = shift | 0;
        const newHi = (((this.maskHi << s) >>> 0) | (this.maskLo >>> (32 - s))) >>> 0;
        const newLo = ((this.maskLo << s) >>> 0);
        this.maskHi = newHi;
        this.maskLo = newLo;
      }

      // mark new max bit
      this.maskLo = (this.maskLo | 1) >>> 0;
      this.max = seq;
      return true;
    }

    // within window
    const diff = (max - seq) >>> 0;
    if (diff >= 64) return false;

    if (diff < 32) {
      const bit = (1 << diff) >>> 0;
      if ((this.maskLo & bit) !== 0) return false;
      this.maskLo = (this.maskLo | bit) >>> 0;
      return true;
    }

    const bit = (1 << (diff - 32)) >>> 0;
    if ((this.maskHi & bit) !== 0) return false;
    this.maskHi = (this.maskHi | bit) >>> 0;
    return true;
  }
}
