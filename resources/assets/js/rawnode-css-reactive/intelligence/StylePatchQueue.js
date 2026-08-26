'use strict';
import { deepFreeze } from './safe.js';
export class StylePatchQueue{constructor(options={}){this.maxPatches=Math.max(1,Number(options.maxPatches||1000));this.maxBytes=Math.max(1024,Number(options.maxBytes||8*1024*1024));this.overflow=options.overflow||'drop-oldest';this.items=[];this.bytes=0;this.dropped=0;}
 enqueue(patch){const bytes=new TextEncoder().encode(JSON.stringify(patch)).byteLength;if(bytes>this.maxBytes)return false;while((this.items.length>=this.maxPatches||this.bytes+bytes>this.maxBytes)&&this.items.length){if(this.overflow==='drop-new'){this.dropped++;return false;}const removed=this.items.shift();this.bytes-=removed.bytes;this.dropped++;}this.items.push({patch,bytes,sequence:Number(patch.targetRevision?.sequence||0)});this.items.sort((a,b)=>a.sequence-b.sequence);this.bytes+=bytes;return true;}
 shift(){const item=this.items.shift();if(!item)return null;this.bytes-=item.bytes;return item.patch;}clear(){this.items=[];this.bytes=0;}snapshot(){return deepFreeze({length:this.items.length,bytes:this.bytes,dropped:this.dropped,sequences:this.items.map((item)=>item.sequence)});}}
export default StylePatchQueue;
