'use strict';
export class HotCssClient {
  constructor(options={}){this.root=options.root||globalThis.document;this.styles=new Map();this.off=null;this.started=false;}
  apply(payload){if(!payload?.id||payload.cssText==null)return false;let style=this.styles.get(payload.id)||this.root?.querySelector?.(`style[data-rn-css-hot="${String(payload.id).replace(/[\"\\]/g,'')}"]`);if(!style&&this.root?.createElement){style=this.root.createElement('style');style.dataset.rnCssHot=payload.id;(this.root.head||this.root.documentElement)?.appendChild(style);this.styles.set(payload.id,style);}if(style){style.textContent=String(payload.cssText);style.dataset.rnCssHash=payload.hash||'';return true;}return false;}
  start(transport=globalThis.RawNode?.live||globalThis.document){if(this.started)return this;this.started=true;const handler=(event)=>this.apply(event?.detail||event);if(typeof transport?.on==='function'){const off=transport.on('css:hot:update',handler);this.off=typeof off==='function'?off:()=>transport.off?.('css:hot:update',handler);}else if(typeof transport?.addEventListener==='function'){transport.addEventListener('css:hot:update',handler);this.off=()=>transport.removeEventListener?.('css:hot:update',handler);}return this;}
  close(){try{this.off?.();}catch{}this.off=null;this.started=false;for(const style of this.styles.values())try{style.remove();}catch{}this.styles.clear();}
}
export default HotCssClient;
