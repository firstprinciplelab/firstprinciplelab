'use strict';
export class HttpLintReport { constructor(analyses={}){this.analyses=analyses;this.issues=Object.freeze(Object.entries(analyses).flatMap(([area,value])=>(value?.issues||[]).map((issue)=>Object.freeze({area,...issue}))));this.errors=this.issues.filter((entry)=>entry.severity==='error').length;this.warnings=this.issues.filter((entry)=>entry.severity!=='error').length;this.ok=this.errors===0;Object.freeze(this);} toJSON(){return{ok:this.ok,errors:this.errors,warnings:this.warnings,issues:this.issues};} }
export default HttpLintReport;
