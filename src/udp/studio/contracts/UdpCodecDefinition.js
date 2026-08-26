'use strict';
import UdpDefinition from './UdpDefinition.js';
import { deepFreeze } from '../support/index.js';
export class UdpCodecDefinition extends UdpDefinition {
  static kind = 'codec';
  static mediaType = 'application/octet-stream';
  static deterministic = true;
  static maximumBytes = 256 * 1024;
  static legacy = false;
  static encode(value) { return value; }
  static decode(value) { return value; }
  static describe() {
    return deepFreeze({
      ...super.describe(),
      mediaType: String(this.mediaType || 'application/octet-stream'),
      deterministic: this.deterministic !== false,
      maximumBytes: Math.max(1, Number(this.maximumBytes) || 256 * 1024),
      legacy: this.legacy === true,
      encoder: this.encode?.name || 'encode',
      decoder: this.decode?.name || 'decode',
    });
  }
}
export default UdpCodecDefinition;
