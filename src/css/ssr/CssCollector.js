'use strict';

import { createHash } from 'node:crypto';
function digest(value){return createHash('sha256').update(String(value)).digest('hex');}
function escapeAttr(value){return String(value??'').replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;');}
export class CssCollector {
  constructor(options={}){this.maxSheets=Math.max(1,Number(options.maxSheets||10000));this.entries=new Map();this.order=[];this.metrics=options.metrics||null;}
  add(input,options={}){const cssText=String(input?.cssText??input??'');const id=String(options.id||input?.id||`css-${digest(cssText).slice(0,16)}`);if(this.entries.has(id))return this.entries.get(id);if(this.entries.size>=this.maxSheets)throw Object.assign(new RangeError('SSR CSS sheet limit exceeded.'),{code:'CSS_SSR_SHEET_LIMIT'});const entry=Object.freeze({id,cssText,hash:input?.hash||digest(cssText),bytes:Buffer.byteLength(cssText),critical:options.critical??input?.critical??false,layer:options.layer||input?.layer||null,media:options.media||input?.media||null,scopeId:input?.scopeId||null,owner:options.owner||input?.owner||null,dependencies:Object.freeze([...(options.dependencies||input?.dependencies||[])].map(String)),priority:Number(options.priority??input?.priority??0)});this.entries.set(id,entry);this.order.push(id);this.metrics?.inc?.('ssr_collect_total');this.metrics?.gauge?.('ssr_sheets',this.entries.size);return entry;}
  get(id){return this.entries.get(String(id))||null;}
  list(options={}){return this.order.map((id)=>this.entries.get(id)).filter((entry)=>entry&&(options.critical==null||entry.critical===options.critical)&&(options.owner==null||entry.owner===options.owner)).sort((a,b)=>b.priority-a.priority||this.order.indexOf(a.id)-this.order.indexOf(b.id));}
  css(options={}){return this.list(options).map((entry)=>entry.cssText).join('\n');}
  render(options={}){const nonce=options.nonce?` nonce="${escapeAttr(options.nonce)}"`:'';return this.list(options).map((entry)=>`<style data-rn-css="${escapeAttr(entry.id)}" data-rn-css-hash="${entry.hash}"${entry.media?` media="${escapeAttr(entry.media)}"`:''}${nonce}>${entry.cssText.replace(/<\/style/gi,'<\\/style')}</style>`).join('');}
  remove(id){const key=String(id);if(!this.entries.delete(key))return false;const index=this.order.indexOf(key);if(index!==-1)this.order.splice(index,1);return true;}
  clear(){this.entries.clear();this.order.length=0;return this;}
  snapshot(){return {count:this.entries.size,bytes:this.list().reduce((n,e)=>n+e.bytes,0),entries:this.list().map((e)=>({...e,dependencies:[...e.dependencies],cssText:undefined}))};}
}
export default CssCollector;
