'use strict';
import HttpLintReport from './HttpLintReport.js';
export class HttpStudioValidator { constructor(options={}){this.analyzers=options.analyzers||{};} async validate(context={}){const analyses={};for(const [name,analyzer] of Object.entries(this.analyzers)){try{analyses[name]=await analyzer.analyze(context);}catch(error){analyses[name]={ok:false,errors:1,warnings:0,issues:[{code:'HTTP_ANALYZER_FAILED',severity:'error',message:error?.message||String(error)}]};}}return new HttpLintReport(analyses);} }
export default HttpStudioValidator;
