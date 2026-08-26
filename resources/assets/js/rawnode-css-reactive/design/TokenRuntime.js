'use strict';
import { effect } from '../../reactive/libs/reactivity.js';
import { scheduleStyleWrite } from '../runtime/StyleScheduler.js';

function safe(name){const value=String(name||'').trim().replace(/[^a-zA-Z0-9._-]+/g,'-');if(!value)throw new TypeError('Token name is required.');return value;}
function flatten(input,prefix='',out={}){for(const [key,value] of Object.entries(input||{})){const path=prefix?`${prefix}.${key}`:key;if(value&&typeof value==='object'&&!Array.isArray(value)&&typeof value!=='function')flatten(value,path,out);else out[path]=value;}return out;}
function read(value){if(typeof value==='function'){try{return read(value());}catch{return'';}}return value==null?'':Array.isArray(value)?value.join(' '):String(value);}
export class TokenRuntime {
  constructor(options={}){this.prefix=options.prefix||'rn';this.target=options.target||globalThis.document?.documentElement||null;this.values=new Map();this.effects=new Map();this.themes=new Map();this.themeAttribute=options.themeAttribute||'data-rn-theme';this.currentTheme=null;}
  variable(name){return `--${this.prefix}-${safe(name).replaceAll('.','-')}`;}
  ref(name,fallback=null){const v=this.variable(name);return fallback==null?`var(${v})`:`var(${v}, ${fallback})`;}
  define(name,value){const key=safe(name);this.values.set(key,value);this.effects.get(key)?.();const stop=effect(()=>{const current=read(value);scheduleStyleWrite(`token:${key}`,()=>this.target?.style?.setProperty(this.variable(key),current));});this.effects.set(key,stop);return this;}
  defineMany(values){for(const [name,value] of Object.entries(flatten(values)))this.define(name,value);return this;}
  set(name,value){return this.define(name,value);}
  get(name){return this.values.get(safe(name));}
  theme(name,values,options={}){const key=safe(name);this.themes.set(key,{name:key,values:structuredClone(values||{}),extends:options.extends||null});return this;}
  resolveTheme(name,trail=[]){const theme=this.themes.get(safe(name));if(!theme)return{};if(trail.includes(theme.name))throw new Error(`Theme cycle: ${[...trail,theme.name].join(' -> ')}`);return {...(theme.extends?this.resolveTheme(theme.extends,[...trail,theme.name]):{}),...flatten(theme.values)};}
  applyTheme(name,target=this.target){const key=safe(name),values=this.resolveTheme(key);for(const [token,value] of Object.entries(values))scheduleStyleWrite(`theme:${key}:${token}`,()=>target?.style?.setProperty(this.variable(token),read(value)));target?.setAttribute?.(this.themeAttribute,key);this.currentTheme=key;return this;}
  dispose(){for(const stop of this.effects.values())try{stop?.();}catch{};this.effects.clear();}
  snapshot(){return Object.freeze({prefix:this.prefix,tokens:[...this.values.keys()],themes:[...this.themes.keys()],currentTheme:this.currentTheme});}
}
export function createTokens(options={}){return new TokenRuntime(options);}
export default TokenRuntime;
