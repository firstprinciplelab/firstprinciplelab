'use strict';

import { stableStringify } from './support.js';

export class SourceConservationAnalyzer {
  async analyze({manager,source='',language='text'}){if(!manager)return {ok:false,issues:[{code:'HIGHLIGHTER_MANAGER_MISSING',severity:'error'}]};const result=manager.tokenizeDetailed(String(source),language,{cache:false,throwOnError:true});const rebuilt=(result.tokens||[]).map((token)=>token.value??token.text??'').join('');return {ok:rebuilt===String(source),language:result.language,tokens:result.tokens?.length||0,sourceBytes:Buffer.byteLength(String(source)),issues:rebuilt===String(source)?[]:[{code:'HIGHLIGHTER_SOURCE_CONSERVATION',severity:'error'}]};}
}
export class ThemeSecurityAnalyzer {
  analyze(theme){const text=stableStringify(theme);const findings=[];for(const [code,pattern] of [['THEME_IMPORT',/@import/i],['THEME_URL',/url\s*\(/i],['THEME_EXPRESSION',/expression\s*\(/i],['THEME_JAVASCRIPT',/javascript\s*:/i]])if(pattern.test(text))findings.push({code,severity:'error'});return {ok:findings.length===0,findings};}
}
export class AccessibilityAnalyzer {
  analyze(component){const label=component?.accessibility?.label;return {ok:Boolean(label),issues:label?[]:[{code:'HIGHLIGHTER_COMPONENT_LABEL',severity:'error',component:component?.id}]};}
}
export class PerformanceBudgetAnalyzer {
  async analyze({manager,source='const value = true;',language='js',budgetMs=25,iterations=100}){if(!manager)return {ok:false,issues:[{code:'HIGHLIGHTER_MANAGER_MISSING',severity:'error'}]};const started=performance.now();for(let i=0;i<iterations;i+=1)manager.highlight(source,language,{cache:false});const durationMs=performance.now()-started;const perOperationMs=durationMs/iterations;return {ok:perOperationMs<=budgetMs,iterations,durationMs,perOperationMs,budgetMs,issues:perOperationMs<=budgetMs?[]:[{code:'HIGHLIGHTER_PERFORMANCE_BUDGET',severity:'error'}]};}
}
export class CodeIntegrationAdapter {
  constructor(app,id,bindings=[]){this.app=app;this.id=id;this.bindings=bindings;}
  resolve(){for(const key of this.bindings){try{const value=this.app?.resolve?.(key)??this.app?.container?.resolve?.(key);if(value)return {key,value};}catch{}}return null;}
  async probe(){const resolved=this.resolve();if(!resolved)return {id:this.id,available:false,ok:true};try{let evidence=null;for(const method of ['securitySnapshot','snapshot','health','status'])if(typeof resolved.value?.[method]==='function'){evidence=await resolved.value[method]();break;}return {id:this.id,available:true,ok:true,binding:resolved.key,evidence:evidence?{available:true}:null};}catch(error){return {id:this.id,available:true,ok:false,error:{name:error.name,message:error.message,code:error.code||null}};}}
}
export const INTEGRATIONS=Object.freeze({view:['view'],editor:['editor','editor.manager'],live:['live','live.runtime'],sdspa:['sdspa','sdspa.manager'],events:['events','event.dispatcher'],importmap:['view.importmap','importmap']});
export function createIntegrationAdapters(app){return Object.fromEntries(Object.entries(INTEGRATIONS).map(([id,bindings])=>[id,new CodeIntegrationAdapter(app,id,bindings)]));}
