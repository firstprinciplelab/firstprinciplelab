'use strict';
import UdpLintReport from './UdpLintReport.js';
export class UdpStudioValidator {
 constructor(options={}){this.analyzers=options.analyzers||[];}
 async validate(registry,context={}){const issues=[];for(const analyzer of this.analyzers){try{const result=await analyzer.analyze(registry,context);issues.push(...(result?.issues||[]));}catch(error){issues.push({code:'UDP_ANALYZER_FAILED',severity:'error',analyzer:analyzer.constructor?.name||'Analyzer',message:error?.message||String(error)});}}return new UdpLintReport(issues);}
}
export default UdpStudioValidator;
