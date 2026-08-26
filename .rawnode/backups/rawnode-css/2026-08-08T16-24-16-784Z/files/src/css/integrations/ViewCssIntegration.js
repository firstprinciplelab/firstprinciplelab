'use strict';
import { ViewStyleCompiler } from './ViewStyleCompiler.js';
/** Additive integration only: never takes rendering or navigation ownership from RawNode View. */
export function installViewCssIntegration(view, css) {
  if (!view || !css) return { installed:false, dispose(){} };
  const installed=[];const helper=(name,fn)=>{try{if(typeof view.helper==='function'){view.helper(name,fn);installed.push(name);return true;}}catch{}return false;};
  helper('css_token',(name,fallback=null)=>css.tokens.ref(name,fallback));helper('css_var',(name,fallback=null)=>css.tokens.ref(name,fallback));helper('css_theme',(name)=>css.themeCss(name));helper('css_tokens',(selector=null)=>css.tokenCss(selector||css.configuration.get('rootSelector')));helper('css_recipe',(name,props={})=>css.recipe(name,props).className);helper('css_atomic',(styles={})=>css.atomicStyle(styles).className);
  const compiler=new ViewStyleCompiler({css});let compilerInstalled=false;
  try{if(typeof view.registerStyleCompiler==='function'){view.registerStyleCompiler('rawnode-css',compiler);compilerInstalled=true;}else if(typeof view.setStyleCompiler==='function'){view.setStyleCompiler(compiler);compilerInstalled=true;}else if(!view.cssCompiler){Object.defineProperty(view,'cssCompiler',{configurable:true,value:compiler});compilerInstalled=true;}}catch{}
  return Object.freeze({installed:installed.length>0||compilerInstalled,helpers:Object.freeze(installed),compilerInstalled,compiler,dispose(){}});
}
export default installViewCssIntegration;
