'use strict';
import TcpDefinition from './TcpDefinition.js';
import { deepFreeze } from '../support/index.js';
export class TcpStreamDefinition extends TcpDefinition {
  static kind = 'stream';
  static direction = 'bidirectional';
  static codec = 'buffer';
  static chunkBytes = 64 * 1024;
  static maxBytes = 64 * 1024 * 1024;
  static checksum = 'sha256';
  static resumable = false;
  static describe() {
    const direction = String(this.direction || 'bidirectional');
    if (!['client-to-server','server-to-client','bidirectional'].includes(direction)) throw new TypeError(`Invalid TCP stream direction [${direction}].`);
    return deepFreeze({ ...super.describe(), direction, codec:String(this.codec||'buffer'), chunkBytes:Math.max(1,Number(this.chunkBytes)||65536), maxBytes:Math.max(1,Number(this.maxBytes)||67108864), checksum:String(this.checksum||'sha256'), resumable:this.resumable===true });
  }
}
export default TcpStreamDefinition;
