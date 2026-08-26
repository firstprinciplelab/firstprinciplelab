'use strict';
export class UdpLintReport {
 constructor(issues=[]){this.issues=Object.freeze([...issues]);this.errors=this.issues.filter((entry)=>entry.severity==='error'||entry.severity==='critical').length;this.warnings=this.issues.filter((entry)=>entry.severity==='warning').length;this.ok=this.errors===0;Object.freeze(this);}
 toJSON(){return{ok:this.ok,errors:this.errors,warnings:this.warnings,issues:this.issues};}
 throwIfInvalid(message='UDP Studio validation failed.'){if(!this.ok){const error=new Error(message);error.code='UDP_STUDIO_VALIDATION_FAILED';error.report=this;throw error;}return this;}
}
export default UdpLintReport;
