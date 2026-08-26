'use strict';
import TcpDefinition from './TcpDefinition.js';
import { deepFreeze } from '../support/index.js';
export class TcpRoomDefinition extends TcpDefinition {
  static kind = 'room';
  static prefix = '';
  static maxMembers = 0;
  static maxRoomsPerConnection = 0;
  static distributed = false;
  static describe() { return deepFreeze({ ...super.describe(), prefix:String(this.prefix||''), maxMembers:Math.max(0,Number(this.maxMembers)||0), maxRoomsPerConnection:Math.max(0,Number(this.maxRoomsPerConnection)||0), distributed:this.distributed===true }); }
  static name(value){return `${this.prefix||''}${String(value)}`;}
}
export default TcpRoomDefinition;
