'use strict';
function safe(name){const value=String(name||'').trim().replace(/[^A-Za-z0-9._-]+/g,'-');if(!value)throw new TypeError('Token name is required.');return value;}
function variable(name,prefix='rn'){return`--${prefix}-${safe(name).replaceAll('.','-')}`;}
export class DesignSystemWorkbench {
  constructor(options={}){this.target=options.target||globalThis.document?.documentElement||null;this.prefix=options.prefix||'rn';this.themeController=options.themeController||globalThis.RawNode?.css?.theme||null;this.maxHistory=Math.max(1,Number(options.maxHistory||200));this.tokens=new Map();this.history=[];this.cursor=-1;this.currentTheme=null;}
  load(document={}){this.tokens.clear();const source=document.tokens?.tokens?Object.fromEntries(document.tokens.tokens.map((entry)=>[entry.name,entry.value])):(document.tokens||{});for(const[name,value]of Object.entries(source))this.tokens.set(name,value);this.currentTheme=document.currentTheme||null;this._commit('load');return this;}
  setToken(name,value,options={}){const key=safe(name);const previous=this.tokens.get(key);this.tokens.set(key,value);this.target?.style?.setProperty?.(variable(key,this.prefix),String(value));if(options.history!==false)this._commit('token',{name:key,previous,value});return this;}
  removeToken(name){const key=safe(name),previous=this.tokens.get(key);this.tokens.delete(key);this.target?.style?.removeProperty?.(variable(key,this.prefix));this._commit('remove-token',{name:key,previous});return this;}
  previewTheme(name,values={},options={}){this.currentTheme=String(name);if(this.themeController?.apply)this.themeController.apply(name,values,{broadcast:false,persist:false,revision:Date.now()});else{this.target?.setAttribute?.('data-rn-theme',name);for(const[token,value]of Object.entries(values))this.setToken(token,value,{history:false});}if(options.history!==false)this._commit('theme',{name,values:structuredClone(values)});return this;}
  _commit(type,detail={}){if(this.cursor<this.history.length-1)this.history.splice(this.cursor+1);this.history.push({type,detail,at:Date.now(),snapshot:this.snapshot({history:false})});if(this.history.length>this.maxHistory)this.history.shift();this.cursor=this.history.length-1;}
  undo(){if(this.cursor<=0)return false;this.cursor--;return this._restore(this.history[this.cursor].snapshot);}
  redo(){if(this.cursor>=this.history.length-1)return false;this.cursor++;return this._restore(this.history[this.cursor].snapshot);}
  _restore(snapshot){this.tokens=new Map(Object.entries(snapshot.tokens||{}));for(const[name,value]of this.tokens)this.target?.style?.setProperty?.(variable(name,this.prefix),String(value));return true;}
  export(){return JSON.stringify({schemaVersion:1,tokens:Object.fromEntries(this.tokens),currentTheme:this.currentTheme},null,2);}
  snapshot(options={}){return Object.freeze({prefix:this.prefix,tokens:Object.fromEntries(this.tokens),currentTheme:this.currentTheme,history:options.history===false?undefined:{length:this.history.length,cursor:this.cursor}});}
}
export default DesignSystemWorkbench;
