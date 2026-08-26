'use strict';
import UdpPeerGroupRegistry from './UdpPeerGroupRegistry.js';
export class UdpPresenceRegistry extends UdpPeerGroupRegistry {
  constructor(options={}){super(options);this.stats={joins:0,leaves:0,touches:0,reads:0,expired:0};}
  join(group,peerId,metadata={}){this.stats.joins++;return super.join(group,peerId,metadata);}
  touch(group,peerId){const value=super.touch(group,peerId);if(value)this.stats.touches++;return value;}
  leave(group,peerId){const value=super.leave(group,peerId);if(value)this.stats.leaves++;return value;}
  members(group,now=Date.now()){const before=this.groups.get(String(group))?.size||0;const value=super.members(group,now);this.stats.reads++;this.stats.expired+=Math.max(0,before-value.length);return value;}
  snapshot(){return{...super.snapshot(),stats:{...this.stats}};}
}
export default UdpPresenceRegistry;
