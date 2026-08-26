'use strict';
import { parseDuration, parseInteger } from '../support/index.js';
export class UdpPeerGroupRegistry {
 constructor(options={}){this.maxGroups=parseInteger(options.maxGroups,100000,{min:1});this.maxPeersPerGroup=parseInteger(options.maxPeersPerGroup,10000,{min:1});this.ttlMs=parseDuration(options.ttlMs,60000,{min:1000});this.groups=new Map();}
 join(group,peerId,metadata={}){const name=String(group);const id=String(peerId);let peers=this.groups.get(name);if(!peers){if(this.groups.size>=this.maxGroups)throw new RangeError('UDP peer-group limit reached.');peers=new Map();this.groups.set(name,peers);}if(!peers.has(id)&&peers.size>=this.maxPeersPerGroup)throw new RangeError(`UDP peer group [${name}] is full.`);const entry=Object.freeze({peerId:id,metadata:Object.freeze({...metadata}),expiresAt:Date.now()+this.ttlMs});peers.set(id,entry);return entry;}
 touch(group,peerId){const value=this.groups.get(String(group))?.get(String(peerId));if(!value)return false;this.groups.get(String(group)).set(String(peerId),Object.freeze({...value,expiresAt:Date.now()+this.ttlMs}));return true;}
 leave(group,peerId){const peers=this.groups.get(String(group));if(!peers)return false;const removed=peers.delete(String(peerId));if(!peers.size)this.groups.delete(String(group));return removed;}
 members(group,now=Date.now()){const peers=this.groups.get(String(group));if(!peers)return[];const output=[];for(const [id,value] of peers){if(value.expiresAt<=now){peers.delete(id);continue;}output.push(value);}if(!peers.size)this.groups.delete(String(group));return output;}
 cleanup(now=Date.now(),limit=2000){let removed=0;for(const [group,peers] of this.groups){for(const [id,value] of peers){if(removed>=limit)return removed;if(value.expiresAt<=now){peers.delete(id);removed++;}}if(!peers.size)this.groups.delete(group);}return removed;}
 snapshot(){return{groups:this.groups.size,members:[...this.groups.values()].reduce((sum,peers)=>sum+peers.size,0),maxGroups:this.maxGroups,maxPeersPerGroup:this.maxPeersPerGroup,ttlMs:this.ttlMs};}
}
export default UdpPeerGroupRegistry;
