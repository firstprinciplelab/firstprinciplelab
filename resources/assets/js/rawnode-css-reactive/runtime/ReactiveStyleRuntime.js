'use strict';
import { effect } from '../../reactive/libs/reactivity.js';
import { scheduleStyleWrite } from './StyleScheduler.js';
import { styleRegistry } from './StyleRegistry.js';
import { scopeCss } from './scope.js';

const HAS_DOCUMENT=typeof document!=='undefined';const HAS_SHEET=typeof CSSStyleSheet!=='undefined'&&typeof CSSStyleSheet.prototype?.replaceSync==='function';let sequence=0;
function valueOf(value){if(value==null)return'';if(typeof value==='function'){try{return valueOf(value());}catch{return'';}}if(Array.isArray(value))return value.map(valueOf).join('');return String(value);}
function hash(text){let h=2166136261;for(let i=0;i<text.length;i++){h^=text.charCodeAt(i);h=Math.imul(h,16777619);}return(h>>>0).toString(36);}
function classify(before){const open=before.lastIndexOf('{'),close=before.lastIndexOf('}');if(open<=close)return'structural';const semi=before.lastIndexOf(';'),colon=before.lastIndexOf(':');return colon>Math.max(open,semi)?'value':'structural';}
function targetForVariables(target){if(!HAS_DOCUMENT)return null;if(!target)return document.documentElement;if(target.nodeType===9)return target.documentElement;if(target instanceof ShadowRoot)return target.host;return target;}
function build(strings,values,id,slots){let out='';for(let i=0;i<strings.length;i++){out+=strings[i];if(i<values.length)out+=slots[i].kind==='value'?`var(${slots[i].variable})`:valueOf(values[i]);}return out;}
function adopt(target,node,sheet){if(!HAS_DOCUMENT)return false;const candidate=target||document;const root=candidate?.shadowRoot||candidate;if(sheet&&root&&'adoptedStyleSheets'in root){if(!root.adoptedStyleSheets.includes(sheet))root.adoptedStyleSheets=[...root.adoptedStyleSheets,sheet];return true;}const parent=root instanceof ShadowRoot?root:root.nodeType===9?root.head:root;if(node&&parent?.appendChild&&!node.isConnected)parent.appendChild(node);return !!node?.isConnected;}

export function createReactiveStyle(strings,values=[],options={}){
  const literal=Array.from(strings||[]);const id=String(options.id||`rncss-${hash(literal.join('§'))}-${++sequence}`);const scopeId=options.scope===false?null:String(options.scopeId||id);const scopeSelector=scopeId?`[${options.scopeAttribute||'data-rn-css-scope'}="${scopeId}"]`:null;
  const slots=values.map((_,i)=>{const kind=classify(literal[i]);return Object.freeze({index:i,kind,variable:`--${id}-${i}`});});const hasStructural=slots.some((s)=>s.kind==='structural');const runtimeConfig=globalThis.__RAWNODE_CSS_CONFIG__||globalThis.RawNodeCssConfig||{};const structuralReactive=options.structuralReactivity??runtimeConfig.runtime?.structuralReactivity??true;
  if(!HAS_DOCUMENT){let cssText=build(literal,values,id,slots.map((s)=>({...s,kind:'structural'})));if(scopeSelector)cssText=scopeCss(cssText,scopeSelector);return Object.freeze({id,scopeId,scopeAttribute:scopeId?(options.scopeAttribute||'data-rn-css-scope'):null,cssText,toString(){return cssText;},dispose(){},adopt(){return false;},snapshot(){return{id,scopeId,ssr:true,slots};}});}
  const node=options.constructable&&HAS_SHEET?null:document.createElement('style');if(node){node.dataset.rnCss=id;if(options.nonce)node.nonce=options.nonce;}
  const sheet=options.constructable&&HAS_SHEET?new CSSStyleSheet():null;const variableTarget=targetForVariables(options.variablesTarget||options.target);const disposers=[];
  const writeSheet=()=>{let text=build(literal,values,id,slots);if(scopeSelector)text=scopeCss(text,scopeSelector);scheduleStyleWrite(`${id}:sheet`,()=>{if(sheet)sheet.replaceSync(text);else node.textContent=text;styleRegistry.metrics.updates++;if(hasStructural)styleRegistry.metrics.structuralUpdates++;});};
  writeSheet();
  slots.forEach((slot)=>{if(slot.kind!=='value')return;const stop=effect(()=>{const next=valueOf(values[slot.index]);scheduleStyleWrite(`${id}:var:${slot.index}`,()=>{variableTarget?.style?.setProperty(slot.variable,next);styleRegistry.metrics.variableUpdates++;});});disposers.push(stop);});
  if(hasStructural&&structuralReactive){const stop=effect(()=>{for(const slot of slots)if(slot.kind==='structural')valueOf(values[slot.index]);writeSheet();});disposers.push(stop);}
  const handle={id,owner:options.owner?String(options.owner):null,scopeId,scopeAttribute:scopeId?(options.scopeAttribute||'data-rn-css-scope'):null,node,sheet,slots,adopt(target=options.target||document){const ok=adopt(target,node,sheet);if(ok)styleRegistry.metrics.adopted++;return handle;},applyScope(element){if(element&&scopeId)element.setAttribute(handle.scopeAttribute,scopeId);return element;},dispose(){for(const stop of disposers.splice(0))try{stop?.();}catch{};for(const slot of slots)if(slot.kind==='value')try{variableTarget?.style?.removeProperty(slot.variable);}catch{};try{node?.remove();}catch{};if(sheet&&options.target&&'adoptedStyleSheets'in options.target)options.target.adoptedStyleSheets=options.target.adoptedStyleSheets.filter((entry)=>entry!==sheet);styleRegistry.detach?.(id,handle);},snapshot(){return Object.freeze({id,owner:handle.owner,scopeId,constructable:!!sheet,adopted:!!node?.isConnected||!!(sheet&&options.target?.adoptedStyleSheets?.includes(sheet)),structuralReactive,slots:slots.map((s)=>({...s}))});}};
  styleRegistry.add(handle);if(options.autoAdopt!==false)handle.adopt();return handle;
}
export default createReactiveStyle;
