'use strict';
import UdpDefinition from './UdpDefinition.js';
import { deepFreeze } from '../support/index.js';
export class UdpHandshakeDefinition extends UdpDefinition {
  static kind = 'handshake';
  static mode = 'required';
  static bindPort = true;
  static cookieTtlMs = 30_000;
  static rateWindowMs = 1_000;
  static rateMaximum = 20;
  static maximumEntries = 65_536;
  static amplificationFactor = 3;
  static maximumUnvalidatedResponseBytes = 64 * 1024;
  static natRebinding = 'reauthenticate-on-rebind';
  static describe() {
    return deepFreeze({
      ...super.describe(),
      mode: String(this.mode || 'required'),
      bindPort: this.bindPort !== false,
      cookieTtlMs: Math.max(1_000, Number(this.cookieTtlMs) || 30_000),
      rateWindowMs: Math.max(100, Number(this.rateWindowMs) || 1_000),
      rateMaximum: Math.max(1, Number(this.rateMaximum) || 20),
      maximumEntries: Math.max(1, Number(this.maximumEntries) || 65_536),
      amplificationFactor: Math.max(1, Number(this.amplificationFactor) || 3),
      maximumUnvalidatedResponseBytes: Math.max(0, Number(this.maximumUnvalidatedResponseBytes) || 64 * 1024),
      natRebinding: String(this.natRebinding || 'reauthenticate-on-rebind'),
    });
  }
}
export default UdpHandshakeDefinition;
